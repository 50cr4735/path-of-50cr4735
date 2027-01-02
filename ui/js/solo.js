// Yolculuk olmadan, tek bir konu hakkında yapılan parçalar: video, oyun, PDF.
// Ana ekranda portalın çevresindeki düğmeler de bu listeden gelir; yeni özellik buraya eklenir.

/** `part`: parçanın açıldığı ekran ve çizimi. `angle`: portalın çevresindeki yeri, derece. */
export const KINDS = {
  video: { icon: 'film', part: 'video', angle: 150, styles: ['lesson', 'story', 'questions', 'cinema'] },
  game: { icon: 'game', part: 'game', angle: -90, styles: ['easy', 'medium', 'hard'] },
  pdf: { icon: 'file', part: 'notes', angle: 30, styles: ['notes', 'summary', 'worksheet'] },
};
export const AMOUNTS = ['low', 'medium', 'high'];

/** Uzunluğun o türdeki karşılığının çeviri anahtarı; çalışma kâğıdı alıştırma sayısıyla ölçülür. */
export const sizeKey = (kind, style, size) => `make.size.${style === 'worksheet' ? style : kind}.${size}`;
