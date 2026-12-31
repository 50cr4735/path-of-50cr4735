// Video sahnelerinin ortak renkleri ve hareket eğrileri.

export const C = {
  ink: '#1b1512', ink2: '#2c221c', ink3: '#4a382c', clay: '#d96b3b', clayHi: '#e98a56', clayLo: '#a8451c',
  bone: '#f2e6cf', bone2: '#cfc0a6', paper: '#efe1c6', faint: '#6a5542',
  gold: '#f2b544', olive: '#a9bc4c', wine: '#a83a4b',
};

export const unit = (value) => Math.min(1, Math.max(0, value));
export const ease = (value) => 1 - (1 - unit(value)) ** 3;
