const { simulate } = require("./xm-strategy-replay");
const {start,h,bars} = JSON.parse(require("node:fs").readFileSync(0,"utf8"));
const {trades,open,checks} = simulate("GOLD",false,h,bars,start,"9999");
let net=0,peak=0,drawdown=0;
for(const trade of trades){
  net+=trade.R;
  peak=Math.max(peak,net);
  drawdown=Math.max(drawdown,peak-net);
}
process.stdout.write(JSON.stringify({checklist:{signalOpen:bars.at(-2).time,checks},start,asOf:bars.at(-1).time,closed:trades.length,wins:trades.filter(t=>t.R>0).length,net,drawdown,open,recent:trades.slice(-25)}));
