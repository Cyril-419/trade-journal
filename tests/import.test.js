const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../js/import.js");
const S = require("../js/stats.js");

test("NinjaTrader trades export", () => {
  const csv = [
    "Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,MAE,MFE,ETD,Bars",
    "1,NQ 03-26,APEX-1234-01,,Long,2,21000.25,21010.25,12/15/2026 8:31:05 AM,12/15/2026 8:40:10 AM,Entry,Exit,$400.00,$400.00,$4.50,$0.00,$0.00,$0.00,3",
    "2,MES 03-26,APEX-1234-01,,Short,3,6050,6052,12/15/2026 1:05:00 PM,12/15/2026 1:20:00 PM,Entry,Stop,($30.00),$370.00,$2.22,$0.00,$0.00,$0.00,1",
  ].join("\n");
  const r = I.parse(csv);
  assert.equal(r.platform, "NinjaTrader");
  assert.deepEqual(r.errors, []);
  assert.equal(r.trades.length, 2);
  const [a, b] = r.trades;
  assert.equal(a.symbol, "NQ"); assert.equal(a.side, "long"); assert.equal(a.date, "2026-12-15"); assert.equal(a.entry_time, "08:31");
  assert.equal(S.tradePnl(a), 395.5);
  assert.equal(b.side, "short"); assert.equal(b.entry_time, "13:05"); assert.equal(S.tradePnl(b), -32.22);
  assert.equal(a.platform_account, "APEX-1234-01");
});

test("Tradovate Performance export works out long vs short from timestamps", () => {
  const csv = [
    "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration",
    "MNQH6,-2,0,0.25,1,2,4,21000.00,21012.50,$100.00,12/16/2026 09:31:02,12/16/2026 09:35:40,4min 38sec",
    "MNQH6,-2,0,0.25,3,4,2,21020.00,21030.00,$40.00,12/16/2026 10:02:00,12/16/2026 10:00:00,2min",
  ].join("\n");
  const r = I.parse(csv);
  assert.equal(r.platform, "Tradovate (Performance)");
  assert.equal(r.trades.length, 2);
  assert.equal(r.trades[0].side, "long"); assert.equal(S.tradePnl(r.trades[0]), 100);
  assert.equal(r.trades[1].side, "short"); assert.equal(r.trades[1].entry, 21030); assert.equal(r.trades[1].entry_time, "10:00");
  assert.equal(S.tradePnl(r.trades[1]), 40);
});

test("Rithmic fills are paired first-in first-out, flat to flat, with scale-ins and flips", () => {
  const csv = [
    "Account,Status,Buy/Sell,Qty To Fill,Symbol,Exchange,Avg Fill Price,Qty Filled,Update Time,Commission Fill Rate",
    "TOP-55,Filled,B,1,ESH6,CME,6000.00,1,2026-12-16 09:30:00,2.10",
    "TOP-55,Filled,B,1,ESH6,CME,5998.00,1,2026-12-16 09:31:00,2.10",
    "TOP-55,Cancelled,S,2,ESH6,CME,0,0,2026-12-16 09:31:30,",
    "TOP-55,Filled,S,3,ESH6,CME,6004.00,3,2026-12-16 09:40:00,2.10", // closes 2 long, opens 1 short
    "TOP-55,Filled,B,1,ESH6,CME,6001.00,1,2026-12-16 09:50:00,2.10",
    "TOP-55,Filled,B,1,MNQH6,CME,21000,1,2026-12-16 11:00:00,0.50",
  ].join("\n");
  const r = I.parse(csv);
  assert.equal(r.platform, "Rithmic");
  assert.equal(r.trades.length, 2);
  const [long, short] = r.trades;
  assert.equal(long.side, "long"); assert.equal(long.qty, 2); assert.equal(long.entry, 5999); assert.equal(long.exit, 6004);
  assert.equal(long.fees, 8.4);
  assert.equal(S.tradePnl(long), 500 - 8.4);
  assert.equal(short.side, "short"); assert.equal(short.qty, 1); assert.equal(short.entry, 6004); assert.equal(short.exit, 6001); assert.equal(short.entry_time, "09:40"); assert.equal(short.fees, 4.2);
  assert.deepEqual(r.open, ["MNQ long 1 still open"]);
});

test("Tradovate Orders export with B/S column", () => {
  const csv = [
    "orderId,Account,Order ID,B/S,Contract,Product,Product Description,avgPrice,filledQty,Fill Time,lastCommandId,Status,_priceFormat,_priceFormatType,_tickSize,spreadDefinitionId,Version ID,Timestamp,Date,Quantity,Text,Type,Limit Price,Stop Price,decimalLimit,decimalStop,Filled Qty,Avg Fill Price,decimalFillAvg",
    "1,MFFU123,1, Buy,MGCG6,MGC,Micro Gold,2650.5,2,12/16/2026 08:00:01,1, Filled,-1,0,0.1,,1,12/16/2026 08:00:00,12/16/26,2,,Market,,,,,2,2650.5,2650.5",
    "2,MFFU123,2, Sell,MGCG6,MGC,Micro Gold,2652.3,2,12/16/2026 08:12:44,2, Filled,-1,0,0.1,,2,12/16/2026 08:12:40,12/16/26,2,,Limit,2652.3,,,,2,2652.3,2652.3",
  ].join("\n");
  const r = I.parse(csv);
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].symbol, "MGC");
  assert.equal(S.tradePnl(r.trades[0]), 36);
});

test("re-importing gives the same keys, so duplicates can be skipped", () => {
  const csv = "Instrument,Account,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time\nES 03-26,A,Long,1,6000,6001,2026-12-16 09:30:00,2026-12-16 09:31:00";
  assert.equal(I.parse(csv).trades[0].import_key, I.parse(csv).trades[0].import_key);
  assert.match(I.parse(csv).trades[0].import_key, /^NinjaTrader:/);
});

test("the journal's own CSV still imports, and junk is rejected", () => {
  const own = S.toCsv([S.normalizeTrade({ date: "2026-12-01", symbol: "NQ", side: "long", qty: 1, entry: 21000, exit: 21005 })]);
  assert.equal(I.parse(own).platform, "WDT Trade Journal CSV");
  assert.equal(I.parse(own).trades.length, 1);
  assert.equal(I.parse("a,b\n1,2").platform, null);
});

test("timestamp formats", () => {
  assert.equal(I.parseWhen("12/16/2026 1:05:00 PM").time, "13:05");
  assert.equal(I.parseWhen("12/16/2026 12:05 AM").time, "00:05");
  assert.equal(I.parseWhen("2026-12-16T09:30:15.123Z").date, "2026-12-16");
  assert.equal(I.parseWhen("12/16/26").date, "2026-12-16");
  assert.equal(I.parseWhen("nope"), null);
});

test("a trade copier's identical trades on different accounts get linked", () => {
  const rows = ["Instrument,Account,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time"];
  for (const a of ["LT-1", "LT-2", "LT-3"]) rows.push(`MNQ 03-26,${a},Long,2,21000,21010,2026-12-16 09:30:00,2026-12-16 09:35:00`);
  rows.push("MNQ 03-26,LT-1,Short,1,21020,21015,2026-12-16 10:00:00,2026-12-16 10:05:00");
  const r = I.parse(rows.join("\n"));
  const groups = r.trades.map((t) => t.copy_group);
  assert.ok(groups[0] && groups[0] === groups[1] && groups[1] === groups[2]);
  assert.equal(groups[3], null);
  assert.equal(new Set(r.trades.map((t) => t.import_key)).size, 4);
});
