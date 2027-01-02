//! Küçük bir MP4 yazıcı.
//!
//! Kareleri ve sesi arayüzdeki WebCodecs sıkıştırır; burası sıkıştırılmış
//! örnekleri, dizini başta duran (hemen oynatılabilen) tek bir dosyaya dizer.

use std::io::{self, Read, Write};

#[derive(Debug, Clone, PartialEq)]
pub enum VideoCodec {
    /// `avcC` kutusunun içeriği.
    Avc(Vec<u8>),
    /// VP9 profil 0, 8 bit, 4:2:0.
    Vp9 { level: u8 },
}

#[derive(Debug, Clone, PartialEq)]
pub enum AudioCodec {
    /// AudioSpecificConfig.
    Aac(Vec<u8>),
    Opus {
        pre_skip: u16,
    },
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    pub size: u32,
    /// Parçanın zaman ölçeğinde süre.
    pub duration: u32,
    pub key: bool,
}

pub struct Video {
    pub codec: VideoCodec,
    pub width: u16,
    pub height: u16,
    pub timescale: u32,
    pub samples: Vec<Sample>,
}

pub struct Audio {
    pub codec: AudioCodec,
    pub sample_rate: u32,
    pub channels: u16,
    pub samples: Vec<Sample>,
}

const MOVIE_TIMESCALE: u32 = 1000;

struct Chunk {
    video: bool,
    samples: u32,
    bytes: u64,
}

/// Ses ve görüntüyü yarım saniyelik parçalar halinde iç içe dizer.
fn interleave(video: &Video, audio: Option<&Audio>) -> Vec<Chunk> {
    struct Cursor<'a> {
        samples: &'a [Sample],
        next: usize,
        time: u64,
        timescale: u64,
    }
    impl Cursor<'_> {
        fn take_until(&mut self, half_seconds: u64) -> (u32, u64) {
            let (mut count, mut bytes) = (0, 0);
            while let Some(sample) = self.samples.get(self.next) {
                if self.time * 2 >= half_seconds * self.timescale {
                    break;
                }
                self.time += u64::from(sample.duration);
                self.next += 1;
                count += 1;
                bytes += u64::from(sample.size);
            }
            (count, bytes)
        }
        fn done(&self) -> bool {
            self.next >= self.samples.len()
        }
    }

    let mut v =
        Cursor { samples: &video.samples, next: 0, time: 0, timescale: u64::from(video.timescale) };
    let mut a = Cursor {
        samples: audio.map_or(&[], |a| &a.samples),
        next: 0,
        time: 0,
        timescale: audio.map_or(1, |a| u64::from(a.sample_rate)),
    };
    let mut chunks = Vec::new();
    let mut window = 1;
    while !v.done() || !a.done() {
        for (cursor, is_video) in [(&mut v, true), (&mut a, false)] {
            let (samples, bytes) = cursor.take_until(window);
            if samples > 0 {
                chunks.push(Chunk { video: is_video, samples, bytes });
            }
        }
        window += 1;
    }
    chunks
}

pub fn write_mp4(
    out: &mut impl Write,
    video: &Video,
    video_data: &mut impl Read,
    audio: Option<&Audio>,
    audio_data: &mut impl Read,
) -> io::Result<()> {
    if video.samples.is_empty() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "goruntu karesi yok"));
    }
    let chunks = interleave(video, audio);
    let media: u64 = chunks.iter().map(|c| c.bytes).sum();

    let ftyp = file_type();
    // Dizinin boyu içindeki konumlara bağlı değil: önce boyu öğren, sonra gerçek konumlarla yaz.
    let index_size = movie(video, audio, &chunks, 0)?.len() as u64;
    let first_byte = ftyp.len() as u64 + index_size + 8;
    if first_byte + media > u64::from(u32::MAX) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "video 4 GB sinirini asiyor"));
    }
    out.write_all(&ftyp)?;
    out.write_all(&movie(video, audio, &chunks, first_byte)?)?;
    out.write_all(&(media as u32 + 8).to_be_bytes())?;
    out.write_all(b"mdat")?;
    for chunk in &chunks {
        let copied = if chunk.video {
            io::copy(&mut video_data.by_ref().take(chunk.bytes), out)?
        } else {
            io::copy(&mut audio_data.by_ref().take(chunk.bytes), out)?
        };
        if copied != chunk.bytes {
            return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "ornek verisi eksik"));
        }
    }
    out.flush()
}

// ---- Kutular --------------------------------------------------------------

fn boxed(name: &[u8; 4], parts: &[&[u8]]) -> Vec<u8> {
    let size = 8 + parts.iter().map(|p| p.len()).sum::<usize>();
    let mut out = Vec::with_capacity(size);
    out.extend((size as u32).to_be_bytes());
    out.extend(name);
    for part in parts {
        out.extend(*part);
    }
    out
}

fn full(name: &[u8; 4], version: u8, flags: u32, parts: &[&[u8]]) -> Vec<u8> {
    let head = (u32::from(version) << 24 | flags).to_be_bytes();
    let mut all: Vec<&[u8]> = vec![&head];
    all.extend(parts);
    boxed(name, &all)
}

fn words(values: &[u32]) -> Vec<u8> {
    values.iter().flat_map(|v| v.to_be_bytes()).collect()
}

fn file_type() -> Vec<u8> {
    boxed(b"ftyp", &[b"isom", &words(&[0x200]), b"isom", b"iso2", b"avc1", b"mp41"])
}

const MATRIX: [u32; 9] = [0x0001_0000, 0, 0, 0, 0x0001_0000, 0, 0, 0, 0x4000_0000];

fn total(samples: &[Sample]) -> u64 {
    samples.iter().map(|s| u64::from(s.duration)).sum()
}

fn scaled(duration: u64, from: u32) -> u32 {
    (duration * u64::from(MOVIE_TIMESCALE) / u64::from(from.max(1))) as u32
}

fn movie(
    video: &Video,
    audio: Option<&Audio>,
    chunks: &[Chunk],
    first_byte: u64,
) -> io::Result<Vec<u8>> {
    let mut offsets = (Vec::new(), Vec::new());
    let mut runs = (Vec::new(), Vec::new());
    let mut position = first_byte;
    for chunk in chunks {
        let (offsets, runs) =
            if chunk.video { (&mut offsets.0, &mut runs.0) } else { (&mut offsets.1, &mut runs.1) };
        offsets.push(position as u32);
        runs.push(chunk.samples);
        position += chunk.bytes;
    }

    let video_ms = scaled(total(&video.samples), video.timescale);
    let audio_ms = audio.map_or(0, |a| scaled(total(&a.samples), a.sample_rate));

    let mut header = words(&[0, 0, MOVIE_TIMESCALE, video_ms.max(audio_ms), 0x0001_0000]);
    // Ses düzeyi (1.0) ve 10 ayrılmış bayt
    header.extend([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    header.extend(words(&MATRIX));
    header.extend([0; 24]);
    header.extend(words(&[if audio.is_some() { 3 } else { 2 }]));

    let mut tracks = track(TrackInfo {
        id: 1,
        duration_ms: video_ms,
        timescale: video.timescale,
        size: Some((video.width, video.height)),
        entry: video_entry(video),
        samples: &video.samples,
        offsets: &offsets.0,
        runs: &runs.0,
    });
    if let Some(audio) = audio {
        tracks.extend(track(TrackInfo {
            id: 2,
            duration_ms: audio_ms,
            timescale: audio.sample_rate,
            size: None,
            entry: audio_entry(audio)?,
            samples: &audio.samples,
            offsets: &offsets.1,
            runs: &runs.1,
        }));
    }
    Ok(boxed(b"moov", &[&full(b"mvhd", 0, 0, &[&header]), &tracks]))
}

struct TrackInfo<'a> {
    id: u32,
    duration_ms: u32,
    timescale: u32,
    /// Yalnızca görüntüde.
    size: Option<(u16, u16)>,
    entry: Vec<u8>,
    samples: &'a [Sample],
    offsets: &'a [u32],
    runs: &'a [u32],
}

fn track(info: TrackInfo) -> Vec<u8> {
    let is_video = info.size.is_some();
    let (width, height) = info.size.unwrap_or((0, 0));

    let mut head = words(&[0, 0, info.id, 0, info.duration_ms, 0, 0]);
    head.extend([0, 0, 0, 0]);
    head.extend(if is_video { [0, 0, 0, 0] } else { [1, 0, 0, 0] });
    head.extend(words(&MATRIX));
    head.extend(words(&[u32::from(width) << 16, u32::from(height) << 16]));

    let mut media_head = words(&[0, 0, info.timescale, total(info.samples) as u32]);
    media_head.extend([0x55, 0xC4, 0, 0]); // dil: "und"

    let (handler, name): (&[u8; 4], &[u8]) =
        if is_video { (b"vide", b"VideoHandler\0") } else { (b"soun", b"SoundHandler\0") };
    let handler = full(b"hdlr", 0, 0, &[&[0; 4], handler, &[0; 12], name]);
    let media_info =
        if is_video { full(b"vmhd", 0, 1, &[&[0; 8]]) } else { full(b"smhd", 0, 0, &[&[0; 4]]) };
    let data_info =
        boxed(b"dinf", &[&full(b"dref", 0, 0, &[&words(&[1]), &full(b"url ", 0, 1, &[])])]);

    let table = boxed(
        b"stbl",
        &[
            &full(b"stsd", 0, 0, &[&words(&[1]), &info.entry]),
            &durations(info.samples),
            &chunk_runs(info.runs),
            &sizes(info.samples),
            &counted(b"stco", info.offsets),
            &if is_video { sync_samples(info.samples) } else { Vec::new() },
        ],
    );
    let media = boxed(
        b"mdia",
        &[
            &full(b"mdhd", 0, 0, &[&media_head]),
            &handler,
            &boxed(b"minf", &[&media_info, &data_info, &table]),
        ],
    );
    boxed(b"trak", &[&full(b"tkhd", 0, 3, &[&head]), &media])
}

fn counted(name: &[u8; 4], values: &[u32]) -> Vec<u8> {
    full(name, 0, 0, &[&words(&[values.len() as u32]), &words(values)])
}

fn durations(samples: &[Sample]) -> Vec<u8> {
    let mut runs: Vec<(u32, u32)> = Vec::new();
    for sample in samples {
        match runs.last_mut() {
            Some((count, duration)) if *duration == sample.duration => *count += 1,
            _ => runs.push((1, sample.duration)),
        }
    }
    let body: Vec<u8> = runs.iter().flat_map(|(count, d)| words(&[*count, *d])).collect();
    full(b"stts", 0, 0, &[&words(&[runs.len() as u32]), &body])
}

fn chunk_runs(runs: &[u32]) -> Vec<u8> {
    let mut entries: Vec<[u32; 3]> = Vec::new();
    for (index, samples) in runs.iter().enumerate() {
        if entries.last().is_none_or(|entry| entry[1] != *samples) {
            entries.push([index as u32 + 1, *samples, 1]);
        }
    }
    let body: Vec<u8> = entries.iter().flat_map(|entry| words(entry)).collect();
    full(b"stsc", 0, 0, &[&words(&[entries.len() as u32]), &body])
}

fn sizes(samples: &[Sample]) -> Vec<u8> {
    let sizes: Vec<u32> = samples.iter().map(|s| s.size).collect();
    full(b"stsz", 0, 0, &[&words(&[0, sizes.len() as u32]), &words(&sizes)])
}

fn sync_samples(samples: &[Sample]) -> Vec<u8> {
    let keys: Vec<u32> = samples
        .iter()
        .enumerate()
        .filter(|(_, sample)| sample.key)
        .map(|(index, _)| index as u32 + 1)
        .collect();
    counted(b"stss", &keys)
}

fn video_entry(video: &Video) -> Vec<u8> {
    let (name, config) = match &video.codec {
        VideoCodec::Avc(config) => (b"avc1", boxed(b"avcC", &[config])),
        VideoCodec::Vp9 { level } => {
            // profil 0, düzey, 8 bit 4:2:0, BT.709
            (b"vp09", full(b"vpcC", 1, 0, &[&[0, *level, 0x82, 1, 1, 1, 0, 0]]))
        }
    };
    let mut entry = vec![0, 0, 0, 0, 0, 0, 0, 1];
    entry.extend([0; 16]);
    entry.extend(video.width.to_be_bytes());
    entry.extend(video.height.to_be_bytes());
    entry.extend(words(&[0x0048_0000, 0x0048_0000, 0]));
    entry.extend([0, 1]);
    entry.extend([0; 32]);
    entry.extend([0, 0x18, 0xFF, 0xFF]);
    boxed(name, &[&entry, &config])
}

fn audio_entry(audio: &Audio) -> io::Result<Vec<u8>> {
    let mut entry = vec![0, 0, 0, 0, 0, 0, 0, 1];
    entry.extend([0; 8]);
    entry.extend(audio.channels.to_be_bytes());
    entry.extend([0, 16, 0, 0, 0, 0]);
    entry.extend((audio.sample_rate << 16).to_be_bytes());

    Ok(match &audio.codec {
        AudioCodec::Aac(config) => {
            if config.is_empty() || config.len() > 64 {
                return Err(io::Error::new(io::ErrorKind::InvalidInput, "AAC ayari gecersiz"));
            }
            let len = config.len() as u8;
            let mut descriptor = vec![0x03, 23 + len, 0, 2, 0, 0x04, 15 + len, 0x40, 0x15];
            descriptor.extend([0; 11]);
            descriptor.extend([0x05, len]);
            descriptor.extend(config);
            descriptor.extend([0x06, 1, 2]);
            boxed(b"mp4a", &[&entry, &full(b"esds", 0, 0, &[&descriptor])])
        }
        AudioCodec::Opus { pre_skip } => {
            let mut config = vec![0, audio.channels as u8];
            config.extend(pre_skip.to_be_bytes());
            config.extend(audio.sample_rate.to_be_bytes());
            config.extend([0, 0, 0]);
            boxed(b"Opus", &[&entry, &boxed(b"dOps", &[&config])])
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(size: u32, duration: u32, key: bool) -> Sample {
        Sample { size, duration, key }
    }

    fn find<'a>(data: &'a [u8], path: &[&[u8; 4]]) -> Option<&'a [u8]> {
        let (name, rest) = path.split_first()?;
        let mut at = 0;
        while at + 8 <= data.len() {
            let size = u32::from_be_bytes(data[at..at + 4].try_into().unwrap()) as usize;
            let body = &data[at + 8..at + size];
            if &data[at + 4..at + 8] == *name {
                return if rest.is_empty() { Some(body) } else { find(body, rest) };
            }
            at += size;
        }
        None
    }

    fn u32s(data: &[u8]) -> Vec<u32> {
        data.as_chunks::<4>().0.iter().map(|c| u32::from_be_bytes(*c)).collect()
    }

    /// 2 saniye, saniyede 10 kare; kare i'nin tüm baytları i, ses paketi i'ninkiler 100+i.
    fn sample_file() -> (Vec<u8>, usize, usize) {
        let video = Video {
            codec: VideoCodec::Avc(vec![1, 0x42, 0, 0x1f]),
            width: 640,
            height: 360,
            timescale: 1000,
            samples: (0..20).map(|i| sample(5 + i, 100, i % 10 == 0)).collect(),
        };
        let audio = Audio {
            codec: AudioCodec::Aac(vec![0x11, 0x90]),
            sample_rate: 48000,
            channels: 2,
            samples: (0..94).map(|_| sample(7, 1024, true)).collect(),
        };
        let bytes = |samples: &[Sample], base: u8| -> Vec<u8> {
            samples
                .iter()
                .enumerate()
                .flat_map(|(i, s)| vec![base.wrapping_add(i as u8); s.size as usize])
                .collect()
        };
        let mut out = Vec::new();
        write_mp4(
            &mut out,
            &video,
            &mut bytes(&video.samples, 0).as_slice(),
            Some(&audio),
            &mut bytes(&audio.samples, 100).as_slice(),
        )
        .unwrap();
        (out, video.samples.len(), audio.samples.len())
    }

    #[test]
    fn chunk_offsets_point_at_the_right_samples() {
        let (file, video_count, audio_count) = sample_file();
        let moov = find(&file, &[b"moov"]).unwrap();
        let tracks: Vec<&[u8]> = {
            let mut tracks = Vec::new();
            let mut at = 0;
            while at < moov.len() {
                let size = u32::from_be_bytes(moov[at..at + 4].try_into().unwrap()) as usize;
                if &moov[at + 4..at + 8] == b"trak" {
                    tracks.push(&moov[at + 8..at + size]);
                }
                at += size;
            }
            tracks
        };
        assert_eq!(tracks.len(), 2);

        for (track, base, count) in [(tracks[0], 0u8, video_count), (tracks[1], 100, audio_count)] {
            let table = find(track, &[b"mdia", b"minf", b"stbl"]).unwrap();
            let sizes = u32s(&find(table, &[b"stsz"]).unwrap()[12..]);
            let offsets = u32s(&find(table, &[b"stco"]).unwrap()[8..]);
            let runs = u32s(&find(table, &[b"stsc"]).unwrap()[8..]);
            assert_eq!(sizes.len(), count);

            let mut index = 0;
            for (chunk, offset) in offsets.iter().enumerate() {
                let per_chunk = runs
                    .as_chunks::<3>()
                    .0
                    .iter()
                    .rev()
                    .find(|run| run[0] as usize <= chunk + 1)
                    .unwrap()[1];
                let mut at = *offset as usize;
                for _ in 0..per_chunk {
                    let size = sizes[index] as usize;
                    let expected = base.wrapping_add(index as u8);
                    assert!(file[at..at + size].iter().all(|b| *b == expected));
                    at += size;
                    index += 1;
                }
            }
            assert_eq!(index, count, "butun ornekler bir parcada olmali");
        }
    }

    #[test]
    fn headers_carry_duration_and_key_frames() {
        let (file, ..) = sample_file();
        assert_eq!(&file[4..8], b"ftyp");
        let movie = find(&file, &[b"moov", b"mvhd"]).unwrap();
        assert_eq!(u32s(movie)[4], 2005, "94 AAC paketi 2005 ms surer");
        assert_eq!(movie.len(), 100);
        assert_eq!(u32s(movie)[9..18], MATRIX, "matris dogru yerde durmali");
        let sync = find(&file, &[b"moov", b"trak", b"mdia", b"minf", b"stbl", b"stss"]).unwrap();
        assert_eq!(u32s(sync), [0, 2, 1, 11]);
        let durations =
            find(&file, &[b"moov", b"trak", b"mdia", b"minf", b"stbl", b"stts"]).unwrap();
        assert_eq!(u32s(durations), [0, 1, 20, 100]);
    }

    #[test]
    fn missing_data_is_an_error() {
        let video = Video {
            codec: VideoCodec::Vp9 { level: 31 },
            width: 16,
            height: 16,
            timescale: 30,
            samples: vec![sample(10, 1, true)],
        };
        let result =
            write_mp4(&mut Vec::new(), &video, &mut [0u8; 4].as_slice(), None, &mut io::empty());
        assert_eq!(result.unwrap_err().kind(), io::ErrorKind::UnexpectedEof);

        let empty = Video { samples: vec![], ..video };
        assert!(
            write_mp4(&mut Vec::new(), &empty, &mut io::empty(), None, &mut io::empty()).is_err()
        );
    }
}
