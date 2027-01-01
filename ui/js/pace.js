// Süreğen canlandırmaların hızı: ekran saniyede kaç kez yenilenirse yenilensin çizilen kare sayısı sınırlıdır.

/** Film çizilirken `busy` olur; ekran kartı filme kalsın diye arka plan seyrekleşir. */
export const pace = { busy: false };

/** İki çizim arasında geçmesi gereken en kısa süre (ms): hareketliyken saniyede 60, dururken 30 kare. */
export const rest = (moving) => (pace.busy ? 45 : moving ? 13 : 30);
