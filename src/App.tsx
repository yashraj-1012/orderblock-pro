import { useEffect, useMemo, useState } from 'react';
import { FileUp, FileSpreadsheet, AlertCircle, CheckCircle2 } from 'lucide-react';
import { parseCandlesCsv } from './lib/csv-candles';
import { detectOrderBlocks, type Candle, type DetectionResult, type OrderBlock, type StructureBreak } from './lib/order-block';
import { detectFairValueGaps, type FairValueGap } from './lib/fair-value-gap';
import { findMultiTimeframeConfluence, type TimeframeOrderBlocks } from './lib/multi-timeframe';
import { detectLiquidity, type LiquidityLevel } from './lib/liquidity';
import { scanStocks, type ScannerRow } from './lib/scanner';
import { evaluatePriceAlerts, type WatchlistItem, type WatchlistAlert, type PriceAlertDirection } from './lib/watchlist';
import { runOrderBlockBacktest, type BacktestResult } from './lib/backtest';
import { createJournalEntry, summarizeJournal, type JournalEntry, type JournalSide } from './lib/trading-journal';
import { parseLocalBackup } from './lib/backup';
import { resampleCandles, type CandleInterval } from './lib/resample';
import { detectLatestStructureAlerts } from './lib/analysis-alerts';
import { fetchBackendMarketCandles, fetchBackendMarketLtp, type BackendLtpQuote } from './lib/market-data';
import OrderBlockChart from './OrderBlockChart';
import EquityCurve from './EquityCurve';
import { Activity, Bell, Bookmark, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleHelp, LayoutDashboard, ListFilter, Menu, Search, Settings2, ShieldCheck, SlidersHorizontal, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react';

type InstrumentMatch = { instrumentKey:string; tradingSymbol:string; name:string; segment:string; instrumentType:string; exchange:string };
type Stock = { symbol:string; sector:string; price:number; change:number; strength:number; zone:'Demand'|'Supply'; distance:string; status:'Fresh'|'Tested'|'At zone' };
const stocks:Stock[] = [
 {symbol:'BANKINDIA',sector:'Banks',price:132.45,change:3.82,strength:198,zone:'Demand',distance:'0.42%',status:'At zone'},
 {symbol:'RBLBANK',sector:'Banks',price:184.20,change:3.14,strength:179,zone:'Demand',distance:'0.68%',status:'Fresh'},
 {symbol:'COALINDIA',sector:'Energy',price:421.70,change:2.65,strength:161,zone:'Demand',distance:'1.12%',status:'Tested'},
 {symbol:'PERSISTENT',sector:'IT',price:6128,change:2.21,strength:149,zone:'Demand',distance:'0.84%',status:'Fresh'},
 {symbol:'HINDALCO',sector:'Metals',price:682.35,change:1.92,strength:137,zone:'Demand',distance:'1.46%',status:'Tested'},
 {symbol:'INDUSINDBK',sector:'Banks',price:986.10,change:-3.41,strength:187,zone:'Supply',distance:'0.31%',status:'At zone'},
 {symbol:'TATASTEEL',sector:'Metals',price:148.65,change:-2.78,strength:164,zone:'Supply',distance:'0.73%',status:'Fresh'},
 {symbol:'WIPRO',sector:'IT',price:291.40,change:-2.14,strength:142,zone:'Supply',distance:'1.08%',status:'Tested'}
];
const nav = [{label:'Overview',icon:LayoutDashboard},{label:'Live scanner',icon:ListFilter},{label:'Backtesting',icon:ChartNoAxesCombined},{label:'Market map',icon:ChartNoAxesCombined},{label:'Stock charts',icon:Activity},{label:'Data import',icon:FileUp},{label:'Market data',icon:Activity},{label:'Watchlist',icon:Bookmark},{label:'Trading journal',icon:Wallet},{label:'Settings',icon:Settings2}];
function StockRow({stock,rank}:{stock:Stock;rank:number}) { return <div className="stock-row"><span className="rank">{String(rank).padStart(2,'0')}</span><div className="stock-name"><b>{stock.symbol}</b><small>{stock.sector}</small></div><div className="stock-move"><b className={stock.change>0?'positive':'negative'}>{stock.change>0?'+':''}{stock.change.toFixed(2)}%</b><small>Day move</small></div><div className="row-zone"><span className={stock.zone==='Demand'?'zone-demand':'zone-supply'}>{stock.zone}</span><small>{stock.distance} away</small></div></div> }
function downloadCsv(filename:string, rows:(string|number)[][]) {
 const csv=rows.map(row=>row.map(value=>{
  const raw=String(value);
  const safe=typeof value==='string'&&/^[=+@\\t\\r]/.test(raw)?"'"+raw:raw;
  return '"'+safe.replace(/"/g,'""')+'"';
 }).join(',')).join('\\r\\n');
 const blob=new Blob(["\\uFEFF",csv],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob);const anchor=document.createElement('a');
 anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function App(){
 const [active,setActive]=useState('Overview'); const [side,setSide]=useState(false); const [query,setQuery]=useState(''); const [onlyZone,setOnlyZone]=useState(false); const [sideFilter,setSideFilter]=useState('All'); const [notice,setNotice]=useState(true); const [importName,setImportName]=useState(''); const [importError,setImportError]=useState(''); const [importResult,setImportResult]=useState<DetectionResult|null>(null); const [importGaps,setImportGaps]=useState<FairValueGap[]>([]); const [importCandles,setImportCandles]=useState<Candle[]>([]); const [candleCount,setCandleCount]=useState(0); const [dateRange,setDateRange]=useState<{first:number;last:number}|null>(null); const [importWarnings,setImportWarnings]=useState<string[]>([]); const [mtfInputs,setMtfInputs]=useState<TimeframeOrderBlocks[]>([]); const [mtfError,setMtfError]=useState(''); const [importLiquidity,setImportLiquidity]=useState<LiquidityLevel[]>([]); const [scannerRows,setScannerRows]=useState<ScannerRow[]>([]); const [scannerError,setScannerError]=useState(''); const [scannerSourceStatus,setScannerSourceStatus]=useState(''); const [providerSymbols,setProviderSymbols]=useState('NIFTY, BANKNIFTY, RELIANCE, TCS, INFY'); const [providerInterval,setProviderInterval]=useState('1d'); const [providerFrom,setProviderFrom]=useState(''); const [providerTo,setProviderTo]=useState(''); const [providerBusy,setProviderBusy]=useState(false); const [providerStatus,setProviderStatus]=useState(''); const [instrumentQuery,setInstrumentQuery]=useState(''); const [instrumentMatches,setInstrumentMatches]=useState<InstrumentMatch[]>([]); const [instrumentBusy,setInstrumentBusy]=useState(false); const [instrumentStatus,setInstrumentStatus]=useState(''); const [healthBusy,setHealthBusy]=useState(false); const [healthStatus,setHealthStatus]=useState(''); const [ltpQuotes,setLtpQuotes]=useState<BackendLtpQuote[]>([]); const [ltpBusy,setLtpBusy]=useState(false); const [ltpStatus,setLtpStatus]=useState(''); const [backtestResult,setBacktestResult]=useState<BacktestResult|null>(null); const [backtestStatus,setBacktestStatus]=useState(''); const [backtestCapital,setBacktestCapital]=useState('100000'); const [backtestRisk,setBacktestRisk]=useState('1'); const [backtestRR,setBacktestRR]=useState('2'); const [backtestFees,setBacktestFees]=useState('5'); const [backtestSlippage,setBacktestSlippage]=useState('2'); const [backtestBusy,setBacktestBusy]=useState(false); const [chartInterval,setChartInterval]=useState<CandleInterval>('15m'); const [chartDatasets,setChartDatasets]=useState<{symbol:string;candles:Candle[]}[]>([]); const [chartSymbol,setChartSymbol]=useState(''); const [mapFilter,setMapFilter]=useState<'All'|'Bullish'|'Bearish'|'Mixed'>('All'); const [journalEntries,setJournalEntries]=useState<JournalEntry[]>(()=>{try{const value=JSON.parse(localStorage.getItem('orderblock.journal')||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item.id==='string'&&typeof item.symbol==='string'&&Number.isFinite(item.netPnl)):[];}catch{return[];}}); const [journalSymbol,setJournalSymbol]=useState(''); const [journalSide,setJournalSide]=useState<JournalSide>('long'); const [journalEntryPrice,setJournalEntryPrice]=useState(''); const [journalExitPrice,setJournalExitPrice]=useState(''); const [journalQuantity,setJournalQuantity]=useState(''); const [journalFees,setJournalFees]=useState('0'); const [journalOpenedAt,setJournalOpenedAt]=useState(''); const [journalClosedAt,setJournalClosedAt]=useState(''); const [journalNotes,setJournalNotes]=useState(''); const [journalStatus,setJournalStatus]=useState(''); const [backupStatus,setBackupStatus]=useState(''); const [backupBusy,setBackupBusy]=useState(false); const [watchlist,setWatchlist]=useState<WatchlistItem[]>(()=>{try{const value=JSON.parse(localStorage.getItem('orderblock.watchlist')||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item.symbol==='string'&&['above','below'].includes(item.direction)&&Number.isFinite(item.threshold)&&item.threshold>0&&typeof item.enabled==='boolean'):[];}catch{return[];}}); const [alertLog,setAlertLog]=useState<WatchlistAlert[]>(()=>{try{const value=JSON.parse(localStorage.getItem('orderblock.alerts')||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item.id==='string'&&typeof item.symbol==='string'&&Number.isFinite(item.asOf)&&Number.isFinite(item.lastPrice)):[];}catch{return[];}}); const [watchSymbol,setWatchSymbol]=useState(''); const [watchThreshold,setWatchThreshold]=useState(''); const [watchDirection,setWatchDirection]=useState<PriceAlertDirection>('above'); const [watchStatus,setWatchStatus]=useState(''); const [notificationPermission,setNotificationPermission]=useState<'default'|'granted'|'denied'|'unsupported'>(()=>typeof Notification==='undefined'?'unsupported':Notification.permission); const [autoMonitorEnabled,setAutoMonitorEnabled]=useState(false); const [autoMonitorInterval,setAutoMonitorInterval]=useState(60);
 const handleCsvUpload = async (file?: File) => {
  if (!file) return;
  setImportError('');
  setImportResult(null);
  setImportGaps([]);
  setImportCandles([]);
  setChartDatasets([]);setChartSymbol('');
  setDateRange(null);
  setImportWarnings([]);
  try {
   const parsed = parseCandlesCsv(await file.text());
   const result = detectOrderBlocks(parsed.candles);
   const gaps = detectFairValueGaps(parsed.candles);
   const liquidity = detectLiquidity(parsed.candles);
   setImportName(file.name);
   setCandleCount(parsed.candles.length);
   setDateRange({first:parsed.candles[0].timestamp,last:parsed.candles[parsed.candles.length-1].timestamp});
   setImportWarnings(parsed.warnings);
   setImportCandles(parsed.candles);
   const csvSymbol=file.name.replace(/\.csv$/i,'').toUpperCase();setChartDatasets([{symbol:csvSymbol,candles:parsed.candles}]);setChartSymbol(csvSymbol);
   setImportResult(result);
   setImportGaps(gaps);
   setImportLiquidity(liquidity);
  } catch (error) {
   setImportError(error instanceof Error ? error.message : 'Unable to read this CSV file.');
  }
 };
 const handleScannerUpload = async (files: FileList | null) => {
  if (!files?.length) return;
  setScannerError('');setChartDatasets([]);setChartSymbol('');
  try {
   const inputs = await Promise.all(Array.from(files).map(async file => {
    const parsed = parseCandlesCsv(await file.text());
    return { symbol: file.name, candles: parsed.candles };
   }));
   setScannerRows(scanStocks(inputs));
   setChartDatasets(inputs.map(item=>({symbol:item.symbol.replace(/\.csv$/i,'').toUpperCase(),candles:item.candles})));setChartSymbol(inputs[0].symbol.replace(/\.csv$/i,'').toUpperCase());
  } catch (error) {
   setScannerRows([]);
   setScannerError(error instanceof Error ? error.message : 'Unable to scan uploaded files.');
  }
 };
 useEffect(()=>{localStorage.setItem('orderblock.journal',JSON.stringify(journalEntries));},[journalEntries]);
 useEffect(()=>{localStorage.setItem('orderblock.watchlist',JSON.stringify(watchlist));},[watchlist]);
 useEffect(()=>{if(!watchlist.some(item=>item.enabled))setAutoMonitorEnabled(false);},[watchlist]);
 useEffect(()=>{localStorage.setItem('orderblock.alerts',JSON.stringify(alertLog));},[alertLog]);
 const handleAddWatchlist = () => {
  const symbol=watchSymbol.trim().toUpperCase();
  const threshold=Number(watchThreshold);
  if(!/^[A-Z0-9._-]{1,30}$/.test(symbol)){setWatchStatus('Enter a valid NSE symbol.');return;}
  if(!Number.isFinite(threshold)||threshold<=0){setWatchStatus('Enter a positive price threshold.');return;}
  if(watchlist.some(item=>item.symbol===symbol&&item.direction===watchDirection&&item.threshold===threshold)){setWatchStatus('This alert is already in your watchlist.');return;}
  if(!watchlist.some(item=>item.symbol===symbol)&&new Set(watchlist.map(item=>item.symbol)).size>=25){setWatchStatus('The watchlist supports up to 25 distinct symbols for quote checks.');return;}
  setWatchlist(previous=>[...previous,{symbol,direction:watchDirection,threshold,enabled:true}]);
  setWatchSymbol('');setWatchThreshold('');setWatchStatus('Added '+symbol+' to your watchlist.');
 };
 const handleEnableNotifications = async () => {
  if(typeof Notification==='undefined'){setNotificationPermission('unsupported');return;}
  try{setNotificationPermission(await Notification.requestPermission());}
  catch{setNotificationPermission('denied');}
 };
 const handleEvaluateWatchlist = async () => {
  if(ltpBusy)return;
  const enabled=watchlist.filter(item=>item.enabled);
  if(!enabled.length){setWatchStatus('Enable at least one price alert first.');return;}
  setLtpBusy(true);setWatchStatus('Requesting current Upstox LTP quotes…');
  try{
   const symbols=[...new Set(enabled.map(item=>item.symbol))];
   const result=await fetchBackendMarketLtp(symbols);
   setLtpQuotes(result.quotes);
   const observations=result.quotes.map(item=>({symbol:item.symbol,lastPrice:item.lastPrice,asOf:Date.parse(item.retrievedAt)}));
   const triggered=evaluatePriceAlerts(watchlist,observations);
   const fresh=triggered.filter(item=>!alertLog.some(existing=>existing.id===item.id));
   setAlertLog(previous=>[...fresh,...previous].slice(0,50));
   if(notificationPermission==='granted') fresh.forEach(item=>{try{new Notification('OrderBlock Pro · '+item.symbol,{body:'Price '+(item.direction==='above'?'reached or exceeded ':'fell to or below ')+'₹'+item.threshold+' · latest LTP ₹'+item.lastPrice.toFixed(2)});}catch{}});
   setWatchStatus(fresh.length+' new alert(s) · '+triggered.length+' condition(s) met from '+result.quotes.length+' provider-reported LTP quotes. Quotes are not a streaming feed.');
   if(result.missingSymbols.length)setWatchStatus('No quote returned for: '+result.missingSymbols.join(', ')+'. '+fresh.length+' new alert(s) from available quotes.');
  }catch(error){setWatchStatus(error instanceof Error?error.message:'Unable to evaluate price alerts. Check Upstox server configuration.');}
  finally{setLtpBusy(false);}
 };
 useEffect(()=>{
  if(!autoMonitorEnabled||!watchlist.some(item=>item.enabled))return;
  const timer=window.setInterval(()=>{void handleEvaluateWatchlist();},autoMonitorInterval*1000);
  return ()=>window.clearInterval(timer);
 },[autoMonitorEnabled,autoMonitorInterval,watchlist,alertLog,notificationPermission,ltpBusy]);
 const handleToggleWatchlist = (symbol:string,direction:PriceAlertDirection,threshold:number) => {
  setWatchlist(previous=>previous.map(item=>item.symbol===symbol&&item.direction===direction&&item.threshold===threshold?{...item,enabled:!item.enabled}:item));
 };
 const handleRemoveWatchlist = (symbol:string,direction:PriceAlertDirection,threshold:number) => {
  setWatchlist(previous=>previous.filter(item=>!(item.symbol===symbol&&item.direction===direction&&item.threshold===threshold)));
 };
 const handleExportBackup = () => {
  const backup={schemaVersion:1,exportedAt:new Date().toISOString(),watchlist,alerts:alertLog,journal:journalEntries};
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='orderblock-pro-backup-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  setBackupStatus('Backup exported with '+watchlist.length+' watchlist rules, '+alertLog.length+' alerts and '+journalEntries.length+' journal entries.');
 };
 const handleImportBackup = async (file?:File) => {
  if(!file)return;
  if(file.size>5*1024*1024){setBackupStatus('Backup file exceeds the 5 MB safety limit.');return;}
  setBackupBusy(true);setBackupStatus('');
  try{
   const backup=parseLocalBackup(await file.text());
   setWatchlist(previous=>{
    const merged=new Map([...backup.watchlist,...previous].map(item=>[[item.symbol,item.direction,item.threshold].join('|'),item]));
    return [...merged.values()];
   });
   setAlertLog(previous=>{
    const merged=new Map([...backup.alerts,...previous].map(item=>[item.id,item]));
    return [...merged.values()].sort((a,b)=>b.asOf-a.asOf).slice(0,50);
   });
   setJournalEntries(previous=>{
    const merged=new Map([...backup.journal,...previous].map(item=>[item.id,item]));
    return [...merged.values()].sort((a,b)=>b.closedAt-a.closedAt);
   });
   setBackupStatus('Backup merged successfully · '+backup.watchlist.length+' watchlist rules · '+backup.alerts.length+' alerts · '+backup.journal.length+' journal entries.');
  }catch(error){setBackupStatus(error instanceof Error?error.message:'Backup import failed. No data was changed.');}
  finally{setBackupBusy(false);}
 };
 const handleAddJournalEntry = () => {
  try{
   const entry=createJournalEntry({
    id:'manual-'+Date.now(),symbol:journalSymbol,side:journalSide,
    entryPrice:Number(journalEntryPrice),exitPrice:Number(journalExitPrice),quantity:Number(journalQuantity),
    fees:Number(journalFees),openedAt:Date.parse(journalOpenedAt+'T09:15:00+05:30'),
    closedAt:Date.parse(journalClosedAt+'T15:30:00+05:30'),notes:journalNotes,source:'manual'
   });
   setJournalEntries(previous=>[entry,...previous]);
   setJournalSymbol('');setJournalEntryPrice('');setJournalExitPrice('');setJournalQuantity('');setJournalFees('0');setJournalOpenedAt('');setJournalClosedAt('');setJournalNotes('');
   setJournalStatus('Trade saved to your browser journal.');
  }catch(error){setJournalStatus(error instanceof Error?error.message:'Unable to save journal entry.');}
 };
 const handleImportBacktestToJournal = () => {
  if(!backtestResult?.trades.length){setJournalStatus('Run a backtest with at least one trade first.');setActive('Trading journal');return;}
  const symbol=importName.replace(/\.csv$/i,'').toUpperCase();
  const imported=backtestResult.trades.map(trade=>createJournalEntry({
   id:'backtest-'+symbol+'-'+trade.id,symbol,side:trade.side,entryPrice:trade.entryPrice,
   exitPrice:trade.exitPrice,quantity:trade.quantity,fees:trade.fees,openedAt:trade.entryAt,
   closedAt:trade.exitAt,notes:'Backtest · '+trade.exitReason+' · '+trade.rMultiple.toFixed(2)+'R · '+trade.blockId,source:'backtest'
  }));
  const existing=new Set(journalEntries.map(item=>item.id));
  const fresh=imported.filter(item=>!existing.has(item.id));
  setJournalEntries(previous=>[...fresh,...previous.filter(item=>!fresh.some(entry=>entry.id===item.id))]);
  setJournalStatus(fresh.length+' backtest trade(s) added to the journal.');
  setActive('Trading journal');
 };
 const handleDeleteJournalEntry = (id:string) => setJournalEntries(previous=>previous.filter(item=>item.id!==id));
 const handleRunBacktest = () => {
  if(importCandles.length<10){setBacktestStatus('Import at least 10 historical candles in Data import before running a backtest.');setBacktestResult(null);return;}
  setBacktestBusy(true);setBacktestStatus('');
  try{
   const result=runOrderBlockBacktest(importCandles,{
    initialCapital:Number(backtestCapital),riskPercent:Number(backtestRisk),riskReward:Number(backtestRR),
    feeBps:Number(backtestFees),slippageBps:Number(backtestSlippage)
   });
   setBacktestResult(result);
   setBacktestStatus('Completed on '+importName+' · '+importCandles.length+' historical candles · no future candle used for signal entry.');
  }catch(error){setBacktestResult(null);setBacktestStatus(error instanceof Error?error.message:'Backtest failed.');}
  finally{setBacktestBusy(false);}
 };
 const handleExportBacktestTrades = () => {
  if(!backtestResult)return;
  const rows=[
   ["trade_id","block_id","side","signal_at_utc","entry_at_utc","exit_at_utc","entry_price","exit_price","stop_loss","take_profit","quantity","gross_pnl","fees","net_pnl","r_multiple","exit_reason"],
   ...backtestResult.trades.map(trade=>[trade.id,trade.blockId,trade.side,new Date(trade.signalAt).toISOString(),new Date(trade.entryAt).toISOString(),new Date(trade.exitAt).toISOString(),trade.entryPrice,trade.exitPrice,trade.stopLoss,trade.takeProfit,trade.quantity,trade.grossPnl,trade.fees,trade.netPnl,trade.rMultiple,trade.exitReason] as (string|number)[])
  ];
  downloadCsv("orderblock-backtest-trades.csv",rows);
 };
 const handleExportEquityCurve = () => {
  if(!backtestResult)return;
  const rows=[
   ["timestamp_utc","equity","realized_equity","unrealized_pnl","drawdown_percent"],
   ...backtestResult.equityCurve.map(point=>[new Date(point.timestamp).toISOString(),point.equity,point.realizedEquity,point.unrealizedPnl,point.drawdownPercent] as (string|number)[])
  ];
  downloadCsv("orderblock-backtest-equity.csv",rows);
 };
 const handleFetchLtp = async () => {
  const symbols=providerSymbols.split(',').map(value=>value.trim().toUpperCase()).filter(Boolean);
  if(!symbols.length||symbols.length>25){setLtpStatus('Enter between 1 and 25 symbols.');return;}
  setLtpBusy(true);setLtpStatus('');
  try{
   const result=await fetchBackendMarketLtp(symbols);
   setLtpQuotes(result.quotes);
   setLtpStatus(result.quotes.length+' provider-reported LTP quotes received at '+new Date(result.metadata.retrievedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST. Not a streaming feed.');
   if(result.missingSymbols.length)setLtpStatus(result.quotes.length+' quotes received; no quote returned for '+result.missingSymbols.join(', ')+'.');
  }catch(error){setLtpQuotes([]);setLtpStatus(error instanceof Error?error.message:'Unable to retrieve LTP quotes.');}
  finally{setLtpBusy(false);}
 };
 const handleHealthCheck = async () => {
  setHealthBusy(true);setHealthStatus('');
  try {
   const response=await fetch('/api/health',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
   const payload=await response.json().catch(()=>({}));
   if(typeof payload.provider!=='string') throw new Error(typeof payload.error==='string'?payload.error:'Health endpoint returned an invalid response.');
   setHealthStatus(payload.provider+' · '+(payload.configured?'server credentials configured':'provider not configured')+' · '+(payload.credentialType||'unknown credential')+' · upstream connectivity not tested');
  } catch(error){setHealthStatus(error instanceof Error?error.message:'Unable to check API configuration.');}
  finally{setHealthBusy(false);}
 };
 const handleInstrumentSearch = async () => {
  const term=instrumentQuery.trim();
  if(term.length<2){setInstrumentStatus('Enter at least 2 characters to search.');return;}
  setInstrumentBusy(true);setInstrumentStatus('');
  try {
   const response=await fetch(`/api/instruments/search?query=${encodeURIComponent(term)}`,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok) throw new Error(typeof payload.error==='string'?payload.error:`Instrument lookup failed (HTTP ${response.status}).`);
   setInstrumentMatches(Array.isArray(payload.instruments)?payload.instruments:[]);
   setInstrumentStatus(`Found ${Array.isArray(payload.instruments)?payload.instruments.length:0} NSE equity/index matches.`);
  } catch(error){setInstrumentMatches([]);setInstrumentStatus(error instanceof Error?error.message:'Unable to search instruments.');}
  finally{setInstrumentBusy(false);}
 };
 const addInstrumentSymbol = (symbol:string) => {
  const current=providerSymbols.split(',').map(value=>value.trim().toUpperCase()).filter(Boolean);
  if(!current.includes(symbol.toUpperCase())) setProviderSymbols([...current,symbol.toUpperCase()].join(', '));
 };
 const handleProviderFetch = async () => {
  const symbols=providerSymbols.split(',').map(value=>value.trim().toUpperCase()).filter(Boolean);
  
  if(!symbols.length||symbols.length>25){setProviderStatus('Enter between 1 and 25 comma-separated symbols.');return;}
  if(!providerFrom||!providerTo){setProviderStatus('Select both From and To dates before requesting historical candles.');return;}
  setProviderBusy(true);setProviderStatus('');setScannerSourceStatus('');
  try {
   const datasets=await Promise.all(symbols.map(symbol=>fetchBackendMarketCandles({symbol,interval:providerInterval,from:providerFrom,to:providerTo})));
   const rows=scanStocks(datasets.map(item=>({symbol:item.symbol,candles:item.candles})));
   const primary=datasets[0];
   const primaryDetection=detectOrderBlocks(primary.candles);
   setImportCandles(primary.candles);setImportName(primary.symbol+'.csv');setChartDatasets(datasets.map(item=>({symbol:item.symbol,candles:item.candles})));setChartSymbol(primary.symbol);setImportResult(primaryDetection);
   setImportGaps(detectFairValueGaps(primary.candles));setImportLiquidity(detectLiquidity(primary.candles));
   setCandleCount(primary.candles.length);setDateRange({first:primary.candles[0].timestamp,last:primary.candles[primary.candles.length-1].timestamp});
   setImportWarnings([]);setImportError('');
   const latest=Math.max(...datasets.map(item=>item.metadata.lastCandleAt??item.candles[item.candles.length-1].timestamp));
   const providers=[...new Set(datasets.map(item=>item.metadata.provider))].join(', ');
   setScannerRows(rows);setScannerSourceStatus(`Historical data from ${providers} · ${datasets.length} symbols · Latest candle ${new Date(latest).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · Not a live quote.`);setActive('Live scanner');
   setProviderStatus(`Loaded ${datasets.length} symbols. Historical data only; provider delay and licensing remain unverified.`);
  } catch(error) {setProviderStatus(error instanceof Error?error.message:'Unable to retrieve provider data.');}
  finally {setProviderBusy(false);}
 };
 const handleTimeframeUpload = async (timeframe: string, file?: File) => {
  if (!file) return;
  setMtfError('');
  try {
   const parsed = parseCandlesCsv(await file.text());
   const detected = detectOrderBlocks(parsed.candles);
   setMtfInputs(previous => [...previous.filter(item => item.timeframe !== timeframe), { timeframe, blocks: detected.orderBlocks }]);
  } catch (error) {
   setMtfError(error instanceof Error ? error.message : 'Unable to analyse timeframe CSV.');
  }
 };
 const chartAnalysis = useMemo<{
  candles:Candle[]; blocks:OrderBlock[]; gaps:FairValueGap[]; breaks:StructureBreak[]; liquidity:LiquidityLevel[]; error?:string
 }|null>(() => {
  const source=chartDatasets.find(item=>item.symbol===chartSymbol)?.candles??importCandles;
  if(!source.length)return null;
  try{
   const candles=resampleCandles(source,chartInterval);
   if(candles.length<8)return {candles,blocks:[],gaps:[],breaks:[],liquidity:[],error:'At least 8 candles are required after resampling. Choose a smaller interval or import more history.'};
   const detection=detectOrderBlocks(candles);
   return {candles,blocks:detection.orderBlocks,gaps:detectFairValueGaps(candles),breaks:detection.structureBreaks,liquidity:detectLiquidity(candles)};
  }catch(error){return {candles:[],blocks:[],gaps:[],breaks:[],liquidity:[],error:error instanceof Error?error.message:'Unable to prepare chart data.'};}
 },[importCandles,chartDatasets,chartSymbol,chartInterval]);
 const confluenceZones = useMemo(() => findMultiTimeframeConfluence(mtfInputs), [mtfInputs]);
 const structureAlerts = useMemo(()=>chartAnalysis?detectLatestStructureAlerts(chartSymbol||importName.replace(/\.csv$/i,'').toUpperCase(),chartAnalysis.candles,chartAnalysis.blocks,chartAnalysis.breaks,chartAnalysis.liquidity,chartAnalysis.gaps):[],[chartAnalysis,chartSymbol,importName]);
 const filtered=useMemo(()=>stocks.filter(s=>(!onlyZone||s.status==='At zone')&&(sideFilter==='All'||(sideFilter==='Bullish'&&s.change>0)||(sideFilter==='Bearish'&&s.change<0))&&s.symbol.toLowerCase().includes(query.toLowerCase())),[onlyZone,sideFilter,query]);
 return <div className="shell">
  <aside className={`sidebar ${side?'show':''}`}><div className="brand"><div className="brand-mark"><Activity size={19}/></div><div><b>OrderBlock <span>Pro</span></b><small>MARKET INTELLIGENCE</small></div><button className="mobile-close" onClick={()=>setSide(false)}><X size={18}/></button></div>
   <div className="workspace"><div className="avatar">OB</div><div><b>Personal workspace</b><small>Research mode</small></div><ChevronDown size={15}/></div>
   <div className="nav-label">WORKSPACE</div>{nav.map(n=><button key={n.label} className={`nav-item ${active===n.label?'selected':''}`} onClick={()=>{setActive(n.label);setSide(false)}}><n.icon size={17}/>{n.label}{n.label==='Live scanner'&&<span className="live-dot"/>}</button>)}
   <div className="nav-label tools-label">PREFERENCES</div><button className="nav-item" onClick={()=>setActive('Settings')}><Settings2 size={17}/>Settings</button><button className="nav-item" onClick={()=>setActive('Methodology')}><CircleHelp size={17}/>Help & methodology</button>
   <div className="sidebar-bottom"><div className="secure"><ShieldCheck size={16}/><span><b>Analysis only</b><small>No broker connection</small></span></div><small className="version">ORDERBLOCK PRO · MVP 0.1.0</small></div>
  </aside>
  {side&&<div className="scrim" onClick={()=>setSide(false)}/>}
  <main className="main"><header className="topbar"><button className="menu-btn" onClick={()=>setSide(true)}><Menu size={19}/></button><div className="crumb">Workspace <ChevronRight size={14}/> <b>{active}</b></div><div className="top-actions"><div className="market-pill"><span/> NSE MARKET <b>DEMO</b></div><button className="icon-btn" aria-label="Notifications"><Bell size={18}/></button><div className="user-avatar">Y</div></div></header>
   <div className="content"><div className="page-heading"><div><div className="eyebrow">MARKET WORKSPACE <span>•</span> DATA SOURCE UNVERIFIED</div><h1>{active==='Overview'?'Market overview':active}</h1><p>Track market strength, order-block zones and liquidity across NSE.</p></div><button className="outline-btn"><SlidersHorizontal size={15}/> Customize view</button></div>
    {notice&&<div className="notice"><div className="notice-icon"><ShieldCheck size={17}/></div><div><b>Research workspace · Sample data</b><span>Market values below are illustrative placeholders, not live prices or trading signals. Configure Upstox in Market Data to fetch provider-reported LTP and historical candles. No WebSocket live stream is connected.</span></div><button aria-label="Dismiss notice" onClick={()=>setNotice(false)}><X size={16}/></button></div>}
    {active==='Market map'&&<section className="import-panel market-map-panel"><div className="import-intro"><div className="import-icon"><ChartNoAxesCombined size={21}/></div><div><h2>NSE structure map</h2><p>A visual overview of directional structure from the symbols currently loaded in the historical scanner. This is not an exchange-wide live heatmap.</p></div></div>{scannerRows.length===0?<div className="csv-help"><b>No scanner dataset loaded</b><span>Import multiple symbol CSVs or fetch historical data in Live scanner first.</span><button className="outline-btn" onClick={()=>setActive('Live scanner')}>Open Live scanner</button></div>:<><div className="map-toolbar"><span>{scannerRows.length} symbols · {scannerSourceStatus||'Loaded historical scanner dataset · not live'}</span><select value={mapFilter} onChange={event=>setMapFilter(event.target.value as typeof mapFilter)}><option value="All">All directions</option><option value="Bullish">Bullish</option><option value="Bearish">Bearish</option><option value="Mixed">Mixed</option></select></div><div className="map-grid">{scannerRows.filter(row=>mapFilter==='All'||row.direction.toLowerCase()===mapFilter.toLowerCase()).map(row=><div className={'map-tile '+row.direction} key={row.symbol}><div className="map-tile-head"><b>{row.symbol}</b><span>{row.score}/100</span></div><strong>₹{row.lastPrice.toLocaleString('en-IN',{maximumFractionDigits:2})}</strong><small>{row.direction.toUpperCase()} STRUCTURE</small><div className="map-tile-foot"><span>{row.nearestZone} zone</span><span>{row.distancePercent===null?'—':row.distancePercent.toFixed(2)+'%'} away</span></div><div className="map-score-track"><i style={{width:row.score+'%'}}/></div></div>)}</div><p className="analysis-disclaimer">Tile color represents the scanner's heuristic directional classification and tile score. It does not represent daily price performance, market capitalization, probability or a trading recommendation.</p></>}</section>}
    {active==='Stock charts'&&<section className="import-panel chart-workspace"><div className="import-intro"><div className="import-icon"><Activity size={21}/></div><div><h2>Stock chart workspace</h2><p>Explore your imported NSE OHLCV dataset with selectable IST-aligned chart intervals and analysis overlays.</p></div></div>{!chartDatasets.length&&!importCandles.length?<div className="csv-help"><b>No chart dataset loaded</b><span>Import an OHLCV CSV in Data import first, or fetch candles from Market Data.</span><button className="outline-btn" onClick={()=>setActive('Data import')}>Open Data import</button></div>:<><div className="chart-toolbar"><div><b>Symbol / dataset</b><span>{chartSymbol||importName.replace(/\.csv$/i,'').toUpperCase()}</span></div>{chartDatasets.length>1&&<label><b>Symbol</b><select value={chartSymbol} onChange={event=>setChartSymbol(event.target.value)}>{chartDatasets.map(item=><option key={item.symbol} value={item.symbol}>{item.symbol}</option>)}</select></label>}<label><b>Chart interval</b><select value={chartInterval} onChange={event=>setChartInterval(event.target.value as CandleInterval)}><option value="1m">1 minute</option><option value="5m">5 minutes</option><option value="15m">15 minutes</option><option value="30m">30 minutes</option><option value="1h">1 hour</option><option value="1d">1 day</option><option value="1w">1 week</option></select></label></div>{chartAnalysis?.error?<div className="import-warning">{chartAnalysis.error}</div>:chartAnalysis&&<><div className="chart-stats"><span>{chartAnalysis.candles.length.toLocaleString()} candles</span><span>{chartAnalysis.blocks.length} order blocks</span><span>{chartAnalysis.gaps.length} FVGs</span><span>{chartAnalysis.breaks.length} BOS/CHoCH</span><span>{chartAnalysis.liquidity.length} liquidity pools</span></div><div className="chart-canvas"><OrderBlockChart candles={chartAnalysis.candles} blocks={chartAnalysis.blocks} gaps={chartAnalysis.gaps} breaks={chartAnalysis.breaks} liquidity={chartAnalysis.liquidity}/></div></>}</>}</section>}
    {active==='Backtesting'&&<section className="import-panel backtest-panel"><div className="import-intro"><div className="import-icon"><ChartNoAxesCombined size={21}/></div><div><h2>Order-block retest backtest</h2><p>Run a conservative historical test on the candles currently loaded in Data import.</p></div></div>{importCandles.length===0?<div className="csv-help"><b>No candle dataset loaded</b><span>Import an OHLCV CSV in Data import first. The imported dataset is kept when you switch pages.</span><button className="outline-btn" onClick={()=>setActive('Data import')}>Open Data import</button></div>:<><div className="backtest-source"><b>Dataset:</b> {importName} · {importCandles.length.toLocaleString()} candles · {new Date(importCandles[0].timestamp).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})} to {new Date(importCandles[importCandles.length-1].timestamp).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})} (IST)</div><div className="backtest-form"><label><b>Initial capital (₹)</b><input type="number" min="1" value={backtestCapital} onChange={event=>setBacktestCapital(event.target.value)}/></label><label><b>Risk per trade (%)</b><input type="number" min="0.1" max="10" step="0.1" value={backtestRisk} onChange={event=>setBacktestRisk(event.target.value)}/></label><label><b>Risk / reward</b><input type="number" min="0.1" max="20" step="0.1" value={backtestRR} onChange={event=>setBacktestRR(event.target.value)}/></label><label><b>Fees (bps per side)</b><input type="number" min="0" max="500" value={backtestFees} onChange={event=>setBacktestFees(event.target.value)}/></label><label><b>Slippage (bps)</b><input type="number" min="0" max="500" value={backtestSlippage} onChange={event=>setBacktestSlippage(event.target.value)}/></label></div><button className="primary-btn" disabled={backtestBusy} onClick={handleRunBacktest}>{backtestBusy?'Running…':'Run backtest'}</button>{backtestStatus&&<div className={backtestResult?'import-success':'import-warning'}>{backtestStatus}</div>}{backtestResult&&<><button className="outline-btn" onClick={handleImportBacktestToJournal}>Add backtest trades to journal</button><div className="backtest-export-actions"><button className="outline-btn" onClick={handleExportBacktestTrades}>Export trades CSV</button><button className="outline-btn" onClick={handleExportEquityCurve}>Export equity CSV</button></div><div className="backtest-metrics"><div><small>FINAL EQUITY</small><b>₹{backtestResult.finalCapital.toLocaleString('en-IN',{maximumFractionDigits:2})}</b></div><div><small>NET P&L</small><b className={backtestResult.netPnl>=0?'positive':'negative'}>{backtestResult.netPnl>=0?'+':''}₹{backtestResult.netPnl.toLocaleString('en-IN',{maximumFractionDigits:2})}</b></div><div><small>RETURN</small><b>{backtestResult.returnPercent.toFixed(2)}%</b></div><div><small>WIN RATE</small><b>{backtestResult.winRate.toFixed(1)}%</b></div><div><small>MAX DRAWDOWN</small><b>{backtestResult.maxDrawdownPercent.toFixed(2)}%</b></div><div><small>PROFIT FACTOR</small><b>{backtestResult.profitFactor===null?'∞':backtestResult.profitFactor.toFixed(2)}</b></div><div><small>AVERAGE R</small><b>{backtestResult.averageR.toFixed(2)}R</b></div><div><small>FEES</small><b>₹{backtestResult.totalFees.toLocaleString('en-IN',{maximumFractionDigits:2})}</b></div><div><small>TRADES</small><b>{backtestResult.trades.length}</b></div></div><EquityCurve points={backtestResult.equityCurve}/><div className="watchlist-table"><h3>Backtest trades</h3>{backtestResult.trades.length===0?<p>No qualifying order-block retest trades were found in this dataset.</p>:<table><thead><tr><th>SIDE</th><th>SIGNAL (IST)</th><th>ENTRY (IST)</th><th>EXIT (IST)</th><th>ENTRY</th><th>EXIT</th><th>QTY</th><th>NET P&L</th><th>R</th><th>EXIT REASON</th></tr></thead><tbody>{backtestResult.trades.map(trade=><tr key={trade.id}><td>{trade.side.toUpperCase()}</td><td>{new Date(trade.signalAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{new Date(trade.entryAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{new Date(trade.exitAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>₹{trade.entryPrice.toFixed(2)}</td><td>₹{trade.exitPrice.toFixed(2)}</td><td>{trade.quantity.toFixed(3)}</td><td className={trade.netPnl>=0?'positive':'negative'}>₹{trade.netPnl.toFixed(2)}</td><td>{trade.rMultiple.toFixed(2)}R</td><td>{trade.exitReason}</td></tr>)}</tbody></table>}</div></>}</>}</section>}
    {active==='Watchlist'&&<section className="import-panel watchlist-panel"><div className="import-intro"><div className="import-icon"><Bookmark size={21}/></div><div><h2>Watchlist and price alerts</h2><p>Save NSE symbols and define price levels to monitor against the latest candle data loaded into the scanner.</p></div></div><div className="analysis-alerts"><div className="analysis-alerts-head"><b>Latest candle structure events</b><small>{structureAlerts.length} confirmed events · {chartSymbol||'No symbol selected'}</small></div>{structureAlerts.length===0?<p>No order-block touch, BOS/CHoCH, liquidity sweep or FVG fill was confirmed on the latest chart candle.</p>:<div className="analysis-alert-list">{structureAlerts.map(item=><div className="analysis-alert-row" key={item.id}><span className={'analysis-alert-type '+item.type.toLowerCase()}>{item.type}</span><b>{item.message}</b><span>₹{item.price.toLocaleString('en-IN',{maximumFractionDigits:2})}</span><small>{new Date(item.timestamp).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</small></div>)}</div>}<small>These events are calculated from the currently selected chart dataset and are not background alerts. Refresh the dataset to evaluate a new final candle.</small></div><div className="watchlist-form"><label><b>Symbol</b><input value={watchSymbol} onChange={event=>setWatchSymbol(event.target.value.toUpperCase())} placeholder="e.g. RELIANCE"/></label><label><b>Condition</b><select value={watchDirection} onChange={event=>setWatchDirection(event.target.value as PriceAlertDirection)}><option value="above">Price at or above</option><option value="below">Price at or below</option></select></label><label><b>Price threshold (₹)</b><input type="number" min="0.01" step="0.05" value={watchThreshold} onChange={event=>setWatchThreshold(event.target.value)} placeholder="e.g. 1500"/></label><button className="primary-btn" onClick={handleAddWatchlist}>Add price alert</button></div>{watchStatus&&<div className="import-success">{watchStatus}</div>}<div className="watchlist-table"><h3>Saved symbols and conditions</h3>{watchlist.length===0?<p>Your watchlist is empty. Add a symbol and price condition above.</p>:<table><thead><tr><th>SYMBOL</th><th>CONDITION</th><th>THRESHOLD</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{watchlist.map(item=><tr key={item.symbol+'-'+item.direction+'-'+item.threshold}><td><b>{item.symbol}</b></td><td>{item.direction==='above'?'At or above':'At or below'}</td><td>₹{item.threshold.toLocaleString('en-IN')}</td><td>{item.enabled?'Enabled':'Paused'}</td><td><button className="outline-btn" onClick={()=>handleToggleWatchlist(item.symbol,item.direction,item.threshold)}>{item.enabled?'Pause':'Enable'}</button> <button className="text-btn" onClick={()=>handleRemoveWatchlist(item.symbol,item.direction,item.threshold)}>Remove</button></td></tr>)}</tbody></table>}</div><div className="watchlist-actions"><button className="primary-btn" disabled={ltpBusy} onClick={handleEvaluateWatchlist}>{ltpBusy?"Checking…":"Check price alerts using Upstox LTP"}</button><button className="outline-btn" onClick={()=>setAutoMonitorEnabled(value=>!value)} disabled={!watchlist.some(item=>item.enabled)}>{autoMonitorEnabled?"Stop auto monitor":"Start auto monitor"}</button><select className="monitor-interval" value={autoMonitorInterval} onChange={event=>setAutoMonitorInterval(Number(event.target.value))}><option value={60}>Every 1 minute</option><option value={120}>Every 2 minutes</option><option value={300}>Every 5 minutes</option></select><button className="outline-btn" onClick={handleEnableNotifications}>Enable browser notifications</button><button className="outline-btn" onClick={()=>setAlertLog([])}>Clear alert history</button><small>Monitor: {autoMonitorEnabled?"running while this tab is open":"stopped"} · notifications: {notificationPermission}</small></div><div className="watchlist-table"><h3>Triggered alert history</h3>{alertLog.length===0?<p>No triggered alerts yet.</p>:<table><thead><tr><th>SYMBOL</th><th>TRIGGER</th><th>LAST CLOSE</th><th>QUOTE RECEIVED (IST)</th></tr></thead><tbody>{alertLog.map(alert=><tr key={alert.id}><td><b>{alert.symbol}</b></td><td>{alert.direction==='above'?'Above':'Below'} ₹{alert.threshold.toLocaleString('en-IN')}</td><td>₹{alert.lastPrice.toLocaleString('en-IN',{maximumFractionDigits:2})}</td><td>{new Date(alert.asOf).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td></tr>)}</tbody></table>}</div><p className="analysis-disclaimer">Price alerts can be checked manually or polled at 1, 2 or 5 minute intervals while this tab remains open. This is not a WebSocket feed and stops when the tab is closed; quote receipt time is not necessarily the exchange trade time. Browser-local watchlist data stays in this browser.</p></section>}
    {active==='Trading journal'&&<section className="import-panel journal-panel"><div className="import-intro"><div className="import-icon"><Wallet size={21}/></div><div><h2>Trading journal</h2><p>Record completed trades, notes and backtest outcomes. Entries are saved in this browser.</p></div></div><div className="journal-form"><label><b>Symbol</b><input value={journalSymbol} onChange={event=>setJournalSymbol(event.target.value.toUpperCase())} placeholder="e.g. TCS"/></label><label><b>Side</b><select value={journalSide} onChange={event=>setJournalSide(event.target.value as JournalSide)}><option value="long">Long</option><option value="short">Short</option></select></label><label><b>Entry price</b><input type="number" min="0.01" step="0.01" value={journalEntryPrice} onChange={event=>setJournalEntryPrice(event.target.value)}/></label><label><b>Exit price</b><input type="number" min="0.01" step="0.01" value={journalExitPrice} onChange={event=>setJournalExitPrice(event.target.value)}/></label><label><b>Quantity</b><input type="number" min="0.001" step="0.001" value={journalQuantity} onChange={event=>setJournalQuantity(event.target.value)}/></label><label><b>Total fees (₹)</b><input type="number" min="0" step="0.01" value={journalFees} onChange={event=>setJournalFees(event.target.value)}/></label><label><b>Entry date</b><input type="date" value={journalOpenedAt} onChange={event=>setJournalOpenedAt(event.target.value)}/></label><label><b>Exit date</b><input type="date" value={journalClosedAt} onChange={event=>setJournalClosedAt(event.target.value)}/></label><label className="journal-notes"><b>Setup / notes</b><textarea rows={2} value={journalNotes} onChange={event=>setJournalNotes(event.target.value)} placeholder="Why did you take this trade? What did you learn?"/></label><button className="primary-btn" onClick={handleAddJournalEntry}>Save trade</button></div>{journalStatus&&<div className="import-success">{journalStatus}</div>}{(()=>{const summary=summarizeJournal(journalEntries);return <div className="backtest-metrics"><div><small>TRADES</small><b>{summary.totalTrades}</b></div><div><small>WIN RATE</small><b>{summary.winRate.toFixed(1)}%</b></div><div><small>NET P&L</small><b className={summary.netPnl>=0?'positive':'negative'}>₹{summary.netPnl.toLocaleString('en-IN',{maximumFractionDigits:2})}</b></div><div><small>FEES</small><b>₹{summary.totalFees.toLocaleString('en-IN',{maximumFractionDigits:2})}</b></div></div>;})()}<div className="watchlist-table"><h3>Trade history</h3>{journalEntries.length===0?<p>No trades recorded yet. Add one above or import completed backtest trades.</p>:<table><thead><tr><th>SYMBOL</th><th>SIDE</th><th>ENTRY</th><th>EXIT</th><th>QTY</th><th>NET P&L</th><th>EXIT DATE (IST)</th><th>SOURCE</th><th>NOTES</th><th></th></tr></thead><tbody>{journalEntries.map(entry=><tr key={entry.id}><td><b>{entry.symbol}</b></td><td>{entry.side.toUpperCase()}</td><td>₹{entry.entryPrice.toFixed(2)}</td><td>₹{entry.exitPrice.toFixed(2)}</td><td>{entry.quantity.toFixed(3)}</td><td className={entry.netPnl>=0?'positive':'negative'}>₹{entry.netPnl.toFixed(2)}</td><td>{new Date(entry.closedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{entry.source}</td><td>{entry.notes||'—'}</td><td><button className="text-btn" onClick={()=>handleDeleteJournalEntry(entry.id)}>Delete</button></td></tr>)}</tbody></table>}</div><p className="analysis-disclaimer">Journal data is stored locally in this browser only. It is not synced across devices or backed up to a server. P&L excludes taxes and charges unless included in the fees field.</p></section>}
    {active==='Settings'&&<section className="import-panel settings-panel"><div className="import-intro"><div className="import-icon"><Settings2 size={21}/></div><div><h2>Settings and data backup</h2><p>Manage local data portability and understand the current app security boundaries.</p></div></div><div className="settings-card"><h3>Regional preferences</h3><p>Market timestamps are displayed in Asia/Kolkata (IST). This setting is fixed for the NSE workspace.</p><p>Market prices are labeled as historical or provider-reported LTP; the app does not infer zero delay or verified exchange entitlements.</p></div><div className="settings-card"><h3>Browser data backup</h3><p>Watchlists, alert history and journal entries are stored in this browser. Export a backup before clearing browser data or changing devices.</p><div className="watchlist-actions"><button className="primary-btn" onClick={handleExportBackup}>Export backup (.json)</button><label className="outline-btn backup-import-label">{backupBusy?'Importing…':'Import backup (.json)'}<input type="file" accept="application/json,.json" disabled={backupBusy} onChange={event=>{void handleImportBackup(event.target.files?.[0]);event.target.value='';}}/></label></div>{backupStatus&&<div className="import-success">{backupStatus}</div>}</div><div className="settings-card"><h3>Security</h3><p>The local market API binds to 127.0.0.1 by default. Never expose the unauthenticated Node API directly to the public internet.</p><p>Upstox credentials belong only in the server environment. Do not paste tokens into this UI, CSV files or GitHub commits.</p><p>Hosted deployment remains disabled until authentication, access controls and a security review are complete.</p></div></section>}
    {active==='Data import'&&<section className="import-panel"><div className="import-intro"><div className="import-icon"><FileSpreadsheet size={21}/></div><div><h2>Import historical candles</h2><p>Upload an OHLCV CSV file to run the order-block engine on your own data. Processing happens in this browser.</p></div></div><label className="upload-zone"><FileUp size={23}/><b>Choose a CSV file</b><span>Required columns: timestamp (or date), open, high, low, close · volume optional</span><input type="file" accept=".csv,text/csv" onChange={event=>handleCsvUpload(event.target.files?.[0])}/></label><div className="csv-help"><b>CSV format example</b><code>timestamp,open,high,low,close,volume</code><span>Use chronological rows with unique timestamps. Unix seconds, milliseconds, and ISO dates are supported.</span></div>{importError&&<div className="import-error"><AlertCircle size={16}/>{importError}</div>}{importResult&&dateRange&&<><div className="import-success"><CheckCircle2 size={16}/> Analysed {importName} · {candleCount.toLocaleString()} candles</div><div className="import-metrics"><div><small>DEMAND BLOCKS</small><b>{importResult.orderBlocks.filter(block=>block.side==='demand').length}</b></div><div><small>SUPPLY BLOCKS</small><b>{importResult.orderBlocks.filter(block=>block.side==='supply').length}</b></div><div><small>STRUCTURE BREAKS</small><b>{importResult.structureBreaks.length}</b></div><div><small>FAIR VALUE GAPS</small><b>{importGaps.length}</b></div></div><div className="import-range">Period: {new Date(dateRange.first).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} – {new Date(dateRange.last).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} (IST)</div>{importWarnings.map(warning=><div className="import-warning" key={warning}>{warning}</div>)}<div className="import-table-wrap"><h3>Market structure breaks</h3>{importResult.structureBreaks.length===0?<p>No confirmed structure breaks were detected.</p>:<table><thead><tr><th>EVENT</th><th>DIRECTION</th><th>LEVEL</th><th>DETECTED (IST)</th><th>TREND AFTER</th></tr></thead><tbody>{importResult.structureBreaks.map((item,index)=><tr key={`${item.detectedAt}-${index}`}><td><span className={item.classification==="CHoCH"?"status at-zone":"status"}>{item.classification}</span></td><td>{item.side}</td><td>{item.level.toLocaleString("en-IN",{maximumFractionDigits:4})}</td><td>{new Date(item.detectedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td><td>{item.trendAfterBreak}</td></tr>)}</tbody></table>}</div><div className="import-table-wrap"><h3>Detected fair value gaps</h3>{importGaps.length===0?<p>No fair value gaps were detected with the current definition.</p>:<table><thead><tr><th>DIRECTION</th><th>GAP LOW</th><th>GAP HIGH</th><th>SIZE</th><th>DETECTED (IST)</th><th>STATUS</th></tr></thead><tbody>{importGaps.map(gap=><tr key={gap.id}><td><span className={gap.side==='bullish'?'zone-demand':'zone-supply'}>{gap.side}</span></td><td>{gap.low.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{gap.high.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{gap.gapPercent.toFixed(3)}%</td><td>{new Date(gap.detectedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td><span className="status">{gap.status}</span></td></tr>)}</tbody></table>}</div><div className="import-table-wrap"><h3>Detected order blocks</h3>{importResult.orderBlocks.length===0?<p>No candidate order blocks were detected with the current default settings.</p>:<table><thead><tr><th>TYPE</th><th>ZONE LOW</th><th>ZONE HIGH</th><th>ORIGIN (IST)</th><th>DETECTED (IST)</th><th>STRENGTH</th><th>STATUS</th></tr></thead><tbody>{importResult.orderBlocks.map(block=><tr key={block.id}><td><span className={block.side==='demand'?'zone-demand':'zone-supply'}>{block.side}</span></td><td>{block.low.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{block.high.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{new Date(block.originTime).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td>{new Date(block.detectedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td><b>{block.strengthScore}/100</b> · {block.strengthLabel}</td><td><span className="status">{block.status}</span></td></tr>)}</tbody></table>}</div><div className="import-table-wrap"><h3>Liquidity pools and sweeps</h3>{importLiquidity.length===0?<p>No equal-high or equal-low liquidity pools were detected with the current settings.</p>:<table><thead><tr><th>POOL</th><th>LEVEL</th><th>TOUCHES</th><th>DETECTED (IST)</th><th>STATUS</th><th>SWEPT (IST)</th></tr></thead><tbody>{importLiquidity.map(level=><tr key={level.id}><td><span className={level.side==='buy-side'?'zone-supply':'zone-demand'}>{level.side}</span></td><td>{level.price.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{level.touches}</td><td>{new Date(level.detectedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td><td><span className={level.status==='swept'?'status at-zone':'status'}>{level.status}</span></td><td>{level.sweptAt?new Date(level.sweptAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'}</td></tr>)}</tbody></table>}<p className="analysis-disclaimer">Liquidity pools are heuristic equal-high/low clusters. A sweep is defined as a wick beyond the level followed by a close back through it.</p></div><div className="import-table-wrap"><h3>Multi-timeframe confluence</h3><p>Import separate candle CSV files for each timeframe. Use the same symbol and comparable date range in every file.</p><div className="timeframe-upload-grid">{['15m','1h','1d'].map(timeframe=><label className="upload-zone" key={timeframe}><b>{timeframe} candles</b><span>{mtfInputs.some(item=>item.timeframe===timeframe)?'Loaded · choose to replace':'Choose timeframe CSV'}</span><input type="file" accept=".csv,text/csv" onChange={event=>handleTimeframeUpload(timeframe,event.target.files?.[0])}/></label>)}</div>{mtfError&&<div className="import-error">{mtfError}</div>}{confluenceZones.length===0?<p>Upload at least one timeframe CSV to calculate overlapping zones.</p>:<table><thead><tr><th>TYPE</th><th>OVERLAP LOW</th><th>OVERLAP HIGH</th><th>TIMEFRAMES</th><th>CONFLUENCE</th></tr></thead><tbody>{confluenceZones.filter(zone=>zone.timeframes.length>1).map(zone=><tr key={zone.id}><td><span className={zone.side==='demand'?'zone-demand':'zone-supply'}>{zone.side}</span></td><td>{zone.low.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{zone.high.toLocaleString('en-IN',{maximumFractionDigits:4})}</td><td>{zone.timeframes.join(', ')}</td><td><b>{zone.confluenceScore}/100</b> · {zone.label}</td></tr>)}</tbody></table>}{confluenceZones.length>0&&!confluenceZones.some(zone=>zone.timeframes.length>1)&&<p>No overlapping same-side zones across the uploaded timeframes.</p>}<p className="analysis-disclaimer">Confluence measures price-range overlap only. It is not a probability, confirmation of institutional activity, or a trading signal.</p></div><p className="analysis-disclaimer">These are algorithmic candidate zones derived from OHLC candles, not verified institutional orders or trading recommendations. Historical status includes later candles in the uploaded file.</p></>}</section>}
    {active==='Market data'&&<section className="import-panel"><div className="import-intro"><div className="import-icon"><Activity size={21}/></div><div><h2>Public market-data connection</h2><p>Connect a provider through the server environment. Provider credentials stay on the server and are never sent to the browser.</p></div></div><div className="csv-help"><b>Provider response contract</b><code>{'{"candles":[{"timestamp":"2026-12-18T10:00:00+05:30","open":100,"high":102,"low":99,"close":101,"volume":12345}]}'}</code><span>Also accepts a top-level array. Minimum 8 chronological candles. Field names: timestamp/date/time, open, high, low, close, optional volume.</span></div><div className="import-table-wrap"><div className="csv-help"><b>Server connection status</b><span>For Upstox, set MARKET_DATA_PROVIDER=upstox and UPSTOX_ANALYTICS_TOKEN on the Node server. Standard NSE symbols are resolved automatically; UPSTOX_INSTRUMENT_MAP is optional for overrides. The browser never receives the token.</span><span>API health endpoint: /api/health · Candle endpoint: /api/market/candles</span><div className="health-check-row"><button className="outline-btn" disabled={healthBusy} onClick={handleHealthCheck}>{healthBusy?"Checking…":"Check server configuration"}</button>{healthStatus&&<small>{healthStatus}</small>}</div></div><div className="instrument-lookup"><div className="lookup-heading"><b>Find NSE instruments automatically</b><span>Search the official Upstox NSE instrument master. Equity and index keys are resolved on the server and cached for 6 hours.</span></div><div className="lookup-search"><input value={instrumentQuery} onChange={event=>setInstrumentQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Enter')handleInstrumentSearch();}} placeholder="Search NIFTY, BANKNIFTY, RELIANCE, TCS…"/><button className="primary-btn" disabled={instrumentBusy} onClick={handleInstrumentSearch}>{instrumentBusy?'Searching…':'Search instruments'}</button></div>{instrumentStatus&&<div className="lookup-status">{instrumentStatus}</div>}{instrumentMatches.length>0&&<div className="lookup-results">{instrumentMatches.map(item=><div className="lookup-result" key={item.instrumentKey}><div><b>{item.tradingSymbol}</b><small>{item.name} · {item.segment}</small><code>{item.instrumentKey}</code></div><button className="outline-btn" onClick={()=>addInstrumentSymbol(item.tradingSymbol)}>Add symbol</button></div>)}</div>}</div><label className="provider-field"><b>Symbols (comma-separated, max 25)</b><input value={providerSymbols} onChange={event=>setProviderSymbols(event.target.value)} placeholder="NIFTY, BANKNIFTY, RELIANCE, TCS"/></label><div className="ltp-workspace"><button className="outline-btn" disabled={ltpBusy} onClick={handleFetchLtp}>{ltpBusy?'Fetching LTP…':'Fetch current LTP quotes'}</button>{ltpStatus&&<div className="lookup-status">{ltpStatus}</div>}{ltpQuotes.length>0&&<div className="watchlist-table"><h3>Latest provider-reported LTP</h3><table><thead><tr><th>SYMBOL</th><th>LAST TRADED PRICE</th><th>PREVIOUS CLOSE</th><th>DAY VOLUME</th><th>RECEIVED (IST)</th></tr></thead><tbody>{ltpQuotes.map(quote=><tr key={quote.instrumentKey}><td><b>{quote.symbol}</b></td><td>₹{quote.lastPrice.toLocaleString('en-IN',{maximumFractionDigits:2})}</td><td>{quote.previousClose===undefined?'—':'₹'+quote.previousClose.toLocaleString('en-IN',{maximumFractionDigits:2})}</td><td>{quote.volume?.toLocaleString('en-IN')??'—'}</td><td>{new Date(quote.retrievedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})}</td></tr>)}</tbody></table></div>}</div><div className="timeframe-upload-grid"><label className="provider-field"><b>Interval</b><select value={providerInterval} onChange={event=>setProviderInterval(event.target.value)}><option value="1m">1 minute</option><option value="5m">5 minutes</option><option value="15m">15 minutes</option><option value="30m">30 minutes</option><option value="1h">1 hour</option><option value="1d">1 day</option><option value="1w">1 week</option></select></label><label className="provider-field"><b>From (required for Upstox)</b><input type="date" value={providerFrom} onChange={event=>setProviderFrom(event.target.value)}/></label><label className="provider-field"><b>To (required for Upstox)</b><input type="date" value={providerTo} onChange={event=>setProviderTo(event.target.value)}/></label></div><button className="primary-btn" disabled={providerBusy} onClick={handleProviderFetch}>{providerBusy?'Fetching candles…':'Fetch market candles and scan'}</button>{providerStatus&&<div className={providerStatus.startsWith('Loaded')?'import-success':'import-warning'}>{providerStatus}</div>}</div><p className="analysis-disclaimer">Upstox mode recommends a read-only Analytics Token (documented 1-year validity) and both dates. Standard NSE equity/index symbols are resolved from the Upstox instrument master; custom overrides can be supplied through UPSTOX_INSTRUMENT_MAP. A standard access token is supported as fallback but expires at 3:30 AM the following day. Never paste tokens into this page or chat. Upstox API market data is restricted to personal use under its usage policy. Historical candle results are explicitly marked historical and unverified; no broker orders are placed.</p></section>}
    {active==='Live scanner'&&<section className="import-panel scanner-import"><div className="import-intro"><div className="import-icon"><ListFilter size={21}/></div><div><h2>Historical NSE stock scanner</h2><p>Upload one OHLCV CSV per symbol (for example RELIANCE.csv, TCS.csv, INFY.csv). Files are analysed locally in your browser.</p></div></div>{scannerSourceStatus&&<div className="import-success">{scannerSourceStatus}</div>}<label className="upload-zone"><FileUp size={23}/><b>Choose multiple stock CSV files</b><span>Each filename becomes its stock symbol · minimum 8 candles per file</span><input type="file" accept=".csv,text/csv" multiple onChange={event=>handleScannerUpload(event.target.files)}/></label>{scannerError&&<div className="import-error"><AlertCircle size={16}/>{scannerError}</div>}{scannerRows.length>0&&<><div className="import-success"><CheckCircle2 size={16}/> Scanned {scannerRows.length} historical symbol datasets · latest closes only</div><div className="table-wrap scanner-results"><table><thead><tr><th>RANK</th><th>SYMBOL</th><th>LATEST CLOSE</th><th>BIAS</th><th>SCORE</th><th>STRONGEST OB</th><th>LAST STRUCTURE</th><th>FVGS</th><th>SWEPT POOLS</th><th>NEAREST ZONE</th><th>DISTANCE</th><th>ZONE STATUS</th><th>AS OF (IST)</th></tr></thead><tbody>{scannerRows.map((row,index)=><tr key={row.symbol}><td>{index+1}</td><td><b className="symbol">{row.symbol}</b></td><td>₹{row.lastPrice.toLocaleString('en-IN',{maximumFractionDigits:2})}</td><td><span className={row.direction==='bullish'?'zone-demand':row.direction==='bearish'?'zone-supply':'status'}>{row.direction}</span></td><td><b>{row.score}/100</b></td><td>{row.strongestBlock}/100</td><td>{row.latestStructure}</td><td>{row.fvgCount}</td><td>{row.sweptPools}</td><td>{row.nearestZone}</td><td>{row.distancePercent===null?'—':row.distancePercent.toFixed(2)+'%'}</td><td>{row.zoneStatus}</td><td>{new Date(row.asOf).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td></tr>)}</tbody></table></div></>}<p className="analysis-disclaimer">Historical/uploaded data only — not live NSE quotes. Score is a transparent heuristic ranking, not a probability, forecast, or trading signal. Compare only datasets with compatible timeframes and date ranges.</p></section>}
    {active==='Overview'&&<section className="index-grid">{['NIFTY 50','BANK NIFTY','F&O ADVANCES','F&O DECLINES'].map(x=><div className="metric-card" key={x}><div className="metric-top">{x}<span className="metric-dot"/></div><div className="metric-value">—</div><div className="metric-change">Awaiting market data</div></div>)}</section>}
    {active==='Overview'&&<section className="section-head"><div><h2>Strength board</h2><p>Illustrative directional ranking and distance from nearest zone.</p></div><button className="text-btn" onClick={()=>setActive('Live scanner')}>Open full scanner <ChevronRight size={15}/></button></section>}
    {active==='Overview'&&<><div className="board-grid"><div className="panel"><div className="panel-head"><div className="panel-title"><span className="bull-icon"><TrendingUp size={16}/></span><div><b>Strongest bullish</b><small>Illustrative sample ranking</small></div></div><span className="count">4 stocks</span></div>{stocks.filter(s=>s.change>0).map((s,i)=><StockRow key={s.symbol} stock={s} rank={i+1}/>)}</div>
     <div className="panel"><div className="panel-head"><div className="panel-title"><span className="bear-icon"><TrendingDown size={16}/></span><div><b>Strongest bearish</b><small>Illustrative sample ranking</small></div></div><span className="count">4 stocks</span></div>{stocks.filter(s=>s.change<0).map((s,i)=><StockRow key={s.symbol} stock={s} rank={i+1}/>)}</div></div>
    <section className="section-head scanner-head"><div><h2>Stock scanner</h2><p>Search symbols, filter direction and identify sample zone proximity.</p></div><div className="scanner-controls"><label className="searchbox"><Search size={15}/><input placeholder="Search NSE stocks" value={query} onChange={e=>setQuery(e.target.value)}/><kbd>⌘ K</kbd></label><button className={`filter-btn ${onlyZone?'active':''}`} onClick={()=>setOnlyZone(!onlyZone)}><span className="checkbox">{onlyZone?'✓':''}</span> Only at zone</button></div></section>
    <div className="panel table-panel"><div className="table-toolbar"><div className="tabs">{['All','Bullish','Bearish'].map(x=><button className={sideFilter===x?'tab active-tab':'tab'} onClick={()=>setSideFilter(x)} key={x}>{x}</button>)}</div><div className="updated"><span/> Illustrative sample · Not connected</div></div><div className="table-wrap"><table><thead><tr><th>STOCK</th><th>SECTOR</th><th>LAST PRICE</th><th>CHANGE</th><th>STRENGTH</th><th>NEAREST ZONE</th><th>DISTANCE</th><th>STATUS</th></tr></thead><tbody>{filtered.map(s=><tr key={s.symbol}><td><b className="symbol">{s.symbol}</b></td><td>{s.sector}</td><td>₹{s.price.toLocaleString('en-IN',{minimumFractionDigits:2})}</td><td className={s.change>0?'positive':'negative'}>{s.change>0?'+':''}{s.change.toFixed(2)}%</td><td><div className="strength"><span style={{width:`${Math.min(s.strength/2,100)}%`}}/>{s.strength}</div></td><td><span className={s.zone==='Demand'?'zone-demand':'zone-supply'}>{s.zone}</span></td><td>{s.distance}</td><td><span className={s.status==='At zone'?'status at-zone':'status'}>{s.status}</span></td></tr>)}{filtered.length===0&&<tr><td colSpan={8} className="empty">No matching sample symbols.</td></tr>}</tbody></table></div><div className="table-foot"><span>{filtered.length} illustrative rows</span><span>Live feed integration is a future milestone</span></div></div>
    <section className="section-head"><div><h2>Historical chart workspace</h2><p>Upload candles in Data import to view price action and detected order-block zones.</p></div><button className="text-btn" onClick={()=>setActive('Data import')}>Import candles <ChevronRight size={15}/></button></section>
    <div className="chart-placeholder"><div className="chart-top"><div><b>Imported OHLC · Candlestick chart</b><small>{importCandles.length ? `${importCandles.length.toLocaleString()} candles loaded from ${importName}` : 'Waiting for an uploaded CSV'}</small></div><span className="chart-badge">{importCandles.length ? 'HISTORICAL DATA' : 'NO DATA'}</span></div><OrderBlockChart candles={importCandles} blocks={importResult?.orderBlocks ?? []} gaps={importGaps} breaks={importResult?.structureBreaks ?? []} liquidity={importLiquidity}/></div></>}
    {active==='Overview'&&<footer><span>OrderBlock Pro · Personal market research workspace</span><span>Technical analysis only · No investment recommendations</span></footer>}
   </div>
  </main>
 </div>
}