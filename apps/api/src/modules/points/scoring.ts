export const GROUP_SIZE = 15;

// All amounts are stored as half points.
export function rewardUnits(answered: number, correct: number): number | null {
  if (!Number.isInteger(correct) || !Number.isInteger(answered) || correct < 0 ||
      correct > answered || answered > GROUP_SIZE) throw new RangeError("Invalid group counts");
  if (answered < GROUP_SIZE) return null;
  if (correct * 100 >= 80 * GROUP_SIZE) return correct * 2;
  if (correct * 100 >= 50 * GROUP_SIZE) return correct;
  return 0;
}
