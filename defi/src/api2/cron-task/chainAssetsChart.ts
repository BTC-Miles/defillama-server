import { fetchHistoricalFromDB } from "../../../l2/storeToDb";
import { sluggifyString } from "../../utils/sluggify";
import { sendMessage } from "../../utils/discord";
import { withTimeout } from "../../utils/shared/withTimeout";
import { storeRouteData } from "../cache/file-cache";
import { runWithRuntimeLogging } from "../utils";

type ChainAssetsChartData = {
  total: string;
  ownTokens?: string;
} & Record<string, string | undefined>;

type ChainAssetsChartPoint = {
  timestamp: number;
  data: ChainAssetsChartData;
};

const CHAIN_ASSETS_CHART_TIMEOUT_MS = 30 * 60 * 1000;

export async function storeChainAssetsCharts() {
  const historical = (await fetchHistoricalFromDB()) as Array<{
    timestamp: string;
    data: Record<string, ChainAssetsChartData>;
  }>;
  const chartsByChain: Record<string, ChainAssetsChartPoint[]> = {};

  for (const point of historical) {
    for (const chain in point.data) {
      let chart = chartsByChain[chain];
      if (!chart) {
        chart = [];
        chartsByChain[chain] = chart;
      }
      chart.push({ timestamp: Number(point.timestamp), data: point.data[chain] });
    }
  }

  const writes: Promise<unknown>[] = [];
  for (const chain in chartsByChain) {
    writes.push(storeRouteData(`/chain-assets/chart/${sluggifyString(chain)}`, chartsByChain[chain]));
  }

  await Promise.all(writes);
  console.log(`wrote chain asset chart files for ${writes.length} chains`);
}

async function run() {
  await withTimeout(CHAIN_ASSETS_CHART_TIMEOUT_MS, storeChainAssetsCharts(), "storeChainAssetsCharts");
}

runWithRuntimeLogging(run, {
  application: "cron-task",
  type: "chain-assets-chart",
}).catch(async (e) => {
  console.error(e);
  const errorMessage = (e as any)?.message ?? (e as any)?.stack ?? JSON.stringify(e);
  if (process.env.DIM_ERROR_CHANNEL_WEBHOOK) await sendMessage(errorMessage, process.env.DIM_ERROR_CHANNEL_WEBHOOK!);
});
