// Filmin o anki görünümünün çizime yön veren özellikleri. Renkler `C` ve `TINT` içindedir; hepsini `theme.js` değiştirir.

/** Uygulamanın kendi görünümü; görünümünü seçmeyen eski filmler ve oyunlar böyle çizilir. */
export const NIGHT = {
  /** Program görünümünü kendisi seçti mi? */
  chosen: false,
  /** Işıklı çizgiler, hologram simgeler ve kesik köşeli levhalar. */
  neon: true,
  /** Parıltı lekelerinin ve çizimden taşan ışığın gücü. */
  halo: 1, bloom: 1,
};

export const mood = { ...NIGHT };
