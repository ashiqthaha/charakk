// Internal offline validation only. In-memory reader options never configure
// a service, grant rights, persist acceptance or return any price observations.
import {historyChart} from '../vm/history-chart.mjs';

try {
  const [, , dir, pin] = process.argv;
  const chart = historyChart({
    CHARAKK_HISTORICAL_DIR: dir, CHARAKK_HISTORICAL_MANIFEST_SHA256: pin,
    CHARAKK_HISTORICAL_SOURCE: 'hf-iex-raw', CHARAKK_HISTORICAL_CHART: 'on',
    CHARAKK_HISTORICAL_DISPLAY_APPROVED: 'yes'
  });
  const issuers = new Set();
  for (const {symbol} of chart.symbols().symbols) {
    const sessions = chart.sessions(symbol).sessions;
    const issuer = sessions[0].issuerId;
    if (issuers.has(issuer)) throw Error();
    issuers.add(issuer);
    for (const session of sessions) {
      // Even step zero admits the entire tape and compares every identity field.
      chart.view(session.sha256, 0);
    }
  }
  console.log('validated');
} catch {
  process.exitCode = 1;
}
