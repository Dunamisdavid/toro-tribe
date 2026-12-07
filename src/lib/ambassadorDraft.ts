/*
  Answers from step 1 of the Ambassador application (/ambassadors),
  carried over to step 2 (/ambassadors/apply). Kept in memory only.
*/
export const ambassadorDraft = { region: '', city: '', why: '' };

export function resetAmbassadorDraft() {
  Object.assign(ambassadorDraft, { region: '', city: '', why: '' });
}