/** Fixed-cardinality durations; never send exact times or personal diary details. */
export function shortDurationBucket(ms){
  const safe=Number.isFinite(ms)?Math.max(0,ms):0;
  return safe<1000?'lt_1s':safe<3000?'1_to_3s':safe<6000?'3_to_6s':'gte_6s';
}
/** Number of CURRENT, not lifetime, saved entries before the newly committed entry. */
export function currentWriteCountBand(before){
  const n=Number.isFinite(before)?Math.max(0,Math.floor(before)):0;
  return n===0?'first_current':n<4?'2_to_4_current':n<9?'5_to_9_current':'10_plus_current';
}
