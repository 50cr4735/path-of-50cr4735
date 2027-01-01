//! Seçilen süreyi basamak sayısına ve takvime çevirir.

/// Bir basamağın aldığı yaklaşık çalışma süresi: video, not, quiz ve görev.
const MINUTES_PER_STAGE: u32 = 40;
const MIN_STAGES: u32 = 3;
pub const MAX_STAGES: u32 = 40;
/// Bir ünitede hedeflenen basamak sayısı.
const STAGES_PER_UNIT: usize = 5;

pub const MAX_DAYS: u32 = 730;

/// Toplam süreye göre basamak sayısı.
pub fn stage_count(days: u32, minutes_per_day: u32) -> usize {
    let total = days.max(1) * minutes_per_day.max(5);
    let rounded = (total + MINUTES_PER_STAGE / 2) / MINUTES_PER_STAGE;
    rounded.clamp(MIN_STAGES, MAX_STAGES) as usize
}

pub fn unit_count(stages: usize) -> usize {
    stages.div_ceil(STAGES_PER_UNIT).max(1)
}

/// `index`. basamağın başladığı ve bittiği gün (1'den başlar, ikisi de dahil).
pub fn day_range(index: usize, stages: usize, days: u32) -> (u32, u32) {
    let (index, stages, days) = (index as u64, stages.max(1) as u64, u64::from(days.max(1)));
    let start = index * days / stages + 1;
    let end = ((index + 1) * days / stages).max(start);
    (start.min(days) as u32, end.min(days) as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn longer_plans_get_more_stages() {
        assert_eq!(stage_count(1, 15), 3, "en az uc basamak");
        assert_eq!(stage_count(7, 30), 5);
        assert_eq!(stage_count(30, 30), 23);
        assert_eq!(stage_count(365, 60), 40, "ust sinir");
        assert!(stage_count(14, 30) > stage_count(7, 30));
        assert!(stage_count(7, 60) > stage_count(7, 30));
    }

    #[test]
    fn schedule_covers_every_day_without_gaps() {
        for days in [1, 3, 7, 14, 30, 90, 365] {
            for minutes in [15, 30, 60, 120] {
                let stages = stage_count(days, minutes);
                let ranges: Vec<_> = (0..stages).map(|i| day_range(i, stages, days)).collect();
                assert_eq!(ranges[0].0, 1);
                assert_eq!(ranges[stages - 1].1, days);
                for pair in ranges.windows(2) {
                    let ((start, end), (next, _)) = (pair[0], pair[1]);
                    assert!(start <= end);
                    assert!(next >= start, "gunler geriye gitmemeli");
                    assert!(next <= end + 1, "arada bos gun kalmamali: {pair:?}");
                }
            }
        }
    }

    #[test]
    fn units_group_about_five_stages() {
        assert_eq!(unit_count(3), 1);
        assert_eq!(unit_count(5), 1);
        assert_eq!(unit_count(6), 2);
        assert_eq!(unit_count(40), 8);
    }
}
