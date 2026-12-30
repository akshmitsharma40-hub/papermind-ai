export type TabId =
  | 'overview'
  | 'pattern'
  | 'repeated'
  | 'units'
  | 'predictions'
  | 'comeback'
  | 'paper'
  | 'accuracy'
  | 'confidence'
  | 'priority'
  | 'sheet';

export const TAB_TITLES: Record<TabId, string> = {
  overview: 'Overview',
  pattern: 'Paper pattern analysis',
  repeated: 'Most repeated questions',
  units: 'Unit-wise prediction',
  predictions: 'Probability-ranked predictions',
  comeback: 'Comeback questions',
  paper: 'Predicted question paper',
  accuracy: 'Prediction accuracy report',
  confidence: 'Confidence scores',
  priority: 'Study priority ranking',
  sheet: 'Revision sheet',
};
