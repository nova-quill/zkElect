import { useState } from 'react';
import { WagmiProvider } from 'wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RainbowKitProvider } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';

import { config } from './config/wagmi';
import { Header } from './components/Header';
import { ElectionForm } from './components/ElectionForm';
import { ElectionsBoard } from './components/ElectionsBoard';
import './styles/Elections.css';
import './App.css';

const queryClient = new QueryClient();

function App() {
  const contractReady =true;
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshElections = () => setRefreshKey((value) => value + 1);

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider locale="en">
          <div className="app-shell">
            <Header />
            <main className="content">
              <section className="grid-two">
                <ElectionForm onCreated={refreshElections} contractReady={contractReady} />
                <div className="panel highlight">
                  <h3>How it works</h3>
                  <ul className="list">
                    <li>Create an election with 2-4 options and a closing time.</li>
                    <li>Voters submit encrypted choices via the relayer.</li>
                    <li>After the deadline, finalize and publish tallies with KMS proofs.</li>
                  </ul>
                  {!contractReady && (
                    <p className="muted">
                      Set your Sepolia contract address to start. The ABI is synced from deployments/sepolia.
                    </p>
                  )}
                </div>
              </section>
              <ElectionsBoard contractReady={contractReady} refreshKey={refreshKey} />
            </main>
          </div>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export default App;
