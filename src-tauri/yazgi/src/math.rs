//! Ağırlık dosyası ve modelin kullandığı az sayıdaki hesap.

use std::collections::HashMap;

use rayon::prelude::*;

/// Bu kadar çarpmadan azı için iş parçacıklarına bölmek kazandırmaz.
const SPLIT: usize = 1 << 21;
const LANES: usize = 16;

/// Dosyadaki adlandırılmış ağırlıklar.
pub struct Weights {
    data: &'static [u8],
    index: HashMap<&'static str, (bool, usize, usize, usize)>,
}

impl Weights {
    pub fn read(file: &'static [u8]) -> Option<Self> {
        let end = file.windows(2).position(|pair| pair == b"\n\n")?;
        let entry = |line: &'static str| {
            let mut parts = line.split(' ');
            let (name, small) = (parts.next()?, parts.next()? == "i8");
            let mut number = || parts.next()?.parse().ok();
            Some((name, (small, number()?, number()?, number()?)))
        };
        let index =
            std::str::from_utf8(&file[..end]).ok()?.lines().map(entry).collect::<Option<_>>()?;
        Some(Self { data: &file[end + 2..], index })
    }

    pub fn names(&self) -> impl Iterator<Item = &'static str> {
        self.index.keys().copied()
    }

    /// Dosya uygulamanın içindedir: adı olmayan ağırlık programlama hatasıdır.
    fn find(&self, name: &str) -> (bool, usize, usize, usize) {
        *self.index.get(name).unwrap_or_else(|| panic!("{name} yok"))
    }

    fn floats(&self, at: usize, count: usize) -> Vec<f32> {
        let bytes = &self.data[at..at + count * 4];
        bytes.as_chunks().0.iter().map(|four| f32::from_le_bytes(*four)).collect()
    }

    pub fn list(&self, name: &str) -> Vec<f32> {
        let (_, rows, cols, at) = self.find(name);
        self.floats(at, rows * cols)
    }

    /// Ağırlık ve varsa eklenen sabitler.
    pub fn matrix(&self, name: &str) -> Matrix {
        let bias = format!("{name}.bias");
        let bias = self.index.contains_key(bias.as_str()).then(|| self.list(&bias));
        Matrix { bias, ..self.matrix_only(name) }
    }

    pub fn matrix_only(&self, name: &str) -> Matrix {
        let (small, rows, cols, at) = self.find(&format!("{name}.weight"));
        let cells = match small {
            true => Cells::Small {
                scale: self.floats(at, rows),
                cells: &self.data[at + rows * 4..at + rows * 4 + rows * cols],
            },
            false => Cells::Full(self.floats(at, rows * cols)),
        };
        Matrix { rows, cols, cells, bias: None }
    }

    pub fn norm(&self, name: &str) -> Norm {
        Norm {
            scale: self.list(&format!("{name}.weight")),
            shift: self.list(&format!("{name}.bias")),
        }
    }
}

enum Cells {
    /// Satır başına ölçek ve 8 bitlik (işaretli) hücreler; dosyadan doğrudan okunur.
    Small {
        scale: Vec<f32>,
        cells: &'static [u8],
    },
    Full(Vec<f32>),
}

pub struct Matrix {
    pub rows: usize,
    pub cols: usize,
    cells: Cells,
    bias: Option<Vec<f32>>,
}

impl Matrix {
    /// Art arda dizilmiş `cols` uzunluğundaki vektörlerin her birini çarpar.
    pub fn apply(&self, x: &[f32]) -> Vec<f32> {
        let count = x.len() / self.cols;
        let mut out = vec![0.0; count * self.rows];
        if count * self.rows * self.cols < SPLIT || count == 1 {
            self.fill(x, &mut out);
        } else {
            let part = count.div_ceil(rayon::current_num_threads() * 2);
            out.par_chunks_mut(part * self.rows)
                .zip(x.par_chunks(part * self.cols))
                .for_each(|(out, x)| self.fill(x, out));
        }
        out
    }

    fn fill(&self, x: &[f32], out: &mut [f32]) {
        for row in 0..self.rows {
            let bias = self.bias.as_ref().map_or(0.0, |bias| bias[row]);
            let (from, to) = (row * self.cols, (row + 1) * self.cols);
            let vectors = x.chunks_exact(self.cols).zip(out[row..].iter_mut().step_by(self.rows));
            match &self.cells {
                Cells::Small { scale, cells } => {
                    for (x, out) in vectors {
                        *out = dot_small(&cells[from..to], x) * scale[row] + bias;
                    }
                }
                Cells::Full(cells) => {
                    for (x, out) in vectors {
                        *out = dot(&cells[from..to], x) + bias;
                    }
                }
            }
        }
    }
}

/// Toplamayı şeritlere böler: derleyici ancak böyle yazılınca vektör komutları kullanabilir.
macro_rules! lanes {
    ($a:expr, $b:expr, $number:expr, $add:expr) => {{
        let (a, b) = ($a.as_chunks::<LANES>(), $b.as_chunks::<LANES>());
        let mut sums = [0f32; LANES];
        for (a, b) in a.0.iter().zip(b.0) {
            for lane in 0..LANES {
                sums[lane] = $add(sums[lane], $number(a[lane]), b[lane]);
            }
        }
        let rest: f32 = a.1.iter().zip(b.1).map(|(&a, &b)| $number(a) * b).sum();
        sums.iter().sum::<f32>() + rest
    }};
}

macro_rules! product {
    ($name:ident, $fast:ident, $cell:ty, $number:expr) => {
        #[cfg(target_arch = "x86_64")]
        #[target_feature(enable = "avx2,fma")]
        fn $fast(a: &[$cell], b: &[f32]) -> f32 {
            lanes!(a, b, $number, |sum, a: f32, b: f32| a.mul_add(b, sum))
        }

        pub fn $name(a: &[$cell], b: &[f32]) -> f32 {
            #[cfg(target_arch = "x86_64")]
            if is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma") {
                // SAFETY: işlemcinin bu komutları tanıdığı hemen yukarıda denetlendi.
                return unsafe { $fast(a, b) };
            }
            lanes!(a, b, $number, |sum, a: f32, b: f32| sum + a * b)
        }
    };
}

product!(dot, dot_fast, f32, |a: f32| a);
product!(dot_small, dot_small_fast, u8, |a: u8| f32::from(a as i8));

pub struct Norm {
    scale: Vec<f32>,
    shift: Vec<f32>,
}

impl Norm {
    /// Her vektörü kendi ortalamasına ve yayılımına göre düzler.
    pub fn apply(&self, x: &[f32]) -> Vec<f32> {
        let size = self.scale.len();
        let mut out = Vec::with_capacity(x.len());
        for x in x.chunks_exact(size) {
            let mean = x.iter().sum::<f32>() / size as f32;
            let spread = x.iter().map(|v| (v - mean) * (v - mean)).sum::<f32>() / size as f32;
            let by = 1.0 / (spread + 1e-5).sqrt();
            out.extend(
                x.iter()
                    .zip(&self.scale)
                    .zip(&self.shift)
                    .map(|((v, scale), shift)| (v - mean) * by * scale + shift),
            );
        }
        out
    }
}

pub fn softmax(x: &mut [f32]) {
    let top = x.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    x.iter_mut().for_each(|v| *v = (*v - top).exp());
    let sum: f32 = x.iter().sum();
    x.iter_mut().for_each(|v| *v /= sum);
}

/// Hata işleviyle tanımlanan GELU (Abramowitz ve Stegun 7.1.26).
pub fn gelu(x: f32) -> f32 {
    let z = x.abs() * std::f32::consts::FRAC_1_SQRT_2;
    let t = 1.0 / (1.0 + 0.327_591_1 * z);
    let curve =
        0.254_829_6 + t * (-0.284_496_74 + t * (1.421_413_7 + t * (-1.453_152 + t * 1.061_405_4)));
    let erf = 1.0 - t * curve * (-z * z).exp();
    0.5 * x * (1.0 + erf.copysign(x))
}

pub fn add(x: &mut [f32], y: &[f32]) {
    x.iter_mut().zip(y).for_each(|(x, y)| *x += y);
}
