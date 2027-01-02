// Grafik ayarı: basit, standart ya da gelişmiş. Programlar her ayarda aynıdır; yalnızca çizimin ayrıntısı değişir.

/**
 * `shadow`: gölge resminin boyu, `texture`: yüzey resimlerinin boyu, `lens`: düz uzayların da film merceğinden geçmesi,
 * `ao`: köşelerde biriken gölge, `dof`: odak dışının yumuşaması, `shafts`: havadaki ışık huzmesinin adım sayısı,
 * `clouds`: bulutların her karede hesaplanması, `plants`: bitkilerin, `drops`: yağmur ve dumanın sıklığı, `fine`: bedenlerin inceliği.
 */
const LEVELS = {
  simple: { level: 0, scale: 0.75, shadow: 1024, texture: 256, lens: false, ao: 0, dof: 0, shafts: 0, blur: 0, clouds: 0, plants: 0.3, blades: 0, drops: 0.4, fine: 0.6 },
  standard: { level: 1, scale: 1, shadow: 2048, texture: 512, lens: false, ao: 8, dof: 0, shafts: 0, blur: 0, clouds: 0, plants: 0.7, blades: 26000, drops: 0.7, fine: 0.8 },
  advanced: { level: 2, scale: 1, shadow: 4096, texture: 1024, lens: true, ao: 14, dof: 1, shafts: 20, blur: 1, clouds: 1, plants: 1, blades: 90000, drops: 1, fine: 1 },
};

export const grade = { ...LEVELS.standard };

export const choose = (name) => Object.assign(grade, LEVELS[name] ?? LEVELS.standard);
