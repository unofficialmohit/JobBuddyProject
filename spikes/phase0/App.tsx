import React, { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { API_MODE, getBaseUrl } from './src/backend/getBaseUrl';

type Check = { ok: boolean; ms: number; detail?: unknown; error?: string };

function App() {
  const [status, setStatus] = useState(`mode: ${API_MODE} · connecting…`);
  const [health, setHealth] = useState('');
  const [results, setResults] = useState<Record<string, Check>>({});

  useEffect(() => {
    const t0 = Date.now();
    (async () => {
      try {
        const base = await getBaseUrl();
        setStatus(`mode: ${API_MODE.toUpperCase()} · ${base} · ready in ${Date.now() - t0} ms`);
        const r = await fetch(`${base}/health`);
        setHealth(`health: ${r.status} ${await r.text()}`);
        if (API_MODE === 'local') {
          // checks run in the background on the embedded server; poll until they're in
          for (let i = 0; i < 20; i++) {
            const s = await (await fetch(`${base}/spike`)).json();
            setResults(s);
            if (s.imapflow_connect) break;
            await new Promise(res => setTimeout(res, 1000));
          }
        }
      } catch (e) {
        setStatus(`mode: ${API_MODE} · FAILED: ${String(e)}`);
      }
    })();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.c}>
        <ScrollView>
          <Text style={styles.h}>JobBuddy · Phase 0</Text>
          <Text style={styles.t}>{status}</Text>
          <Text style={styles.t}>{health}</Text>
          {Object.entries(results).map(([k, v]) => (
            <Text key={k} style={v.ok ? styles.ok : styles.bad}>
              {v.ok ? '✅' : '❌'} {k} ({v.ms} ms)
            </Text>
          ))}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, padding: 16, backgroundColor: '#fff' },
  h: { fontSize: 20, fontWeight: '700', marginBottom: 8, color: '#000' },
  t: { color: '#111', marginBottom: 4 },
  ok: { marginTop: 6, color: '#065f46' },
  bad: { marginTop: 6, color: '#b91c1c' },
});

export default App;
