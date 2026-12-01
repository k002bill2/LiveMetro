/**
 * Bucket row fields current consumers read (#467). Allow-list ⊇ this list is a test invariant:
 * dropping any of these from ROW_FIELDS breaks the app's server mode or the positions doc.
 * - src/services/arrival/serverArrivalSource.ts STRING_FIELDS (row validation)
 * - src/services/api/seoulSubwayApi.ts convertToAppTrain (server rows → Train)
 * - src/services/arrival/arrivalService.ts (server row ordering / filtering)
 * - functions/src/services/realtimeArrival/positions.ts derivePositions (positions doc input)
 */
export const CONSUMER_ROW_FIELDS: readonly string[] = [
  'arvlCd', 'arvlMsg2', 'arvlMsg3', 'barvlDt', 'bstatnNm', 'btrainNo', 'btrainSttus', 'lstcarAt',
  'ordkey', 'recptnDt', 'statnId', 'statnNm', 'subwayHeading', 'subwayId', 'subwayNm', 'trainLineNm',
  'updnLine',
];
