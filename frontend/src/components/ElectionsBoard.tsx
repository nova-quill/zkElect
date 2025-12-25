import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { Contract } from 'ethers';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import '../styles/Elections.css';

type Election = {
  id: number;
  name: string;
  options: string[];
  endTime: number;
  finalized: boolean;
  resultsPublished: boolean;
  publicResults: number[];
};

type Props = {
  contractReady: boolean;
  refreshKey?: number;
};

export function ElectionsBoard({ contractReady, refreshKey }: Props) {
  const { address, isConnected } = useAccount();
  const signer = useEthersSigner();
  const publicClient = usePublicClient();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [elections, setElections] = useState<Election[]>([]);
  const [hasVoted, setHasVoted] = useState<Record<number, boolean>>({});
  const [voteSelections, setVoteSelections] = useState<Record<number, number>>({});
  const [decryptedTallies, setDecryptedTallies] = useState<Record<number, number[]>>({});
  const [loadingList, setLoadingList] = useState(false);
  const [actionState, setActionState] = useState<{ vote?: number; finalize?: number; publish?: number }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const readyAddress = useMemo(() => {
    const zero = '0x0000000000000000000000000000000000000000';
    return contractReady && CONTRACT_ADDRESS.toLowerCase() !== zero;
  }, [contractReady]);

  const loadElections = useCallback(async () => {
    if (!publicClient || !readyAddress) {
      setElections([]);
      return;
    }
    setLoadingList(true);
    setError(null);
    try {
      const count = await publicClient.readContract({
        address: CONTRACT_ADDRESS as `0x${string}`,
        abi: CONTRACT_ABI,
        functionName: 'getElectionCount',
      });
      const total = Number(count ?? 0n);
      const rows: Election[] = [];
      for (let i = 0; i < total; i++) {
        const data = await publicClient.readContract({
          address: CONTRACT_ADDRESS as `0x${string}`,
          abi: CONTRACT_ABI,
          functionName: 'getElection',
          args: [BigInt(i)],
        });
        const electionTuple = data as unknown as [string, string[], bigint, boolean, boolean];
        let rawResults: readonly (number | bigint)[] = [];
        if (electionTuple[4]) {
          rawResults = (await publicClient.readContract({
            address: CONTRACT_ADDRESS as `0x${string}`,
            abi: CONTRACT_ABI,
            functionName: 'getPublicResults',
            args: [BigInt(i)],
          })) as readonly (number | bigint)[];
        }
        const publicResults = electionTuple[4] ? Array.from(rawResults, (v) => Number(v)) : [];

        rows.push({
          id: i,
          name: electionTuple[0],
          options: electionTuple[1],
          endTime: Number(electionTuple[2]),
          finalized: electionTuple[3],
          resultsPublished: electionTuple[4],
          publicResults,
        });
      }
      rows.sort((a, b) => b.id - a.id);
      setElections(rows);

      if (address) {
        const votes: Record<number, boolean> = {};
        for (const row of rows) {
          const voted = await publicClient.readContract({
            address: CONTRACT_ADDRESS as `0x${string}`,
            abi: CONTRACT_ABI,
            functionName: 'hasUserVoted',
            args: [BigInt(row.id), address],
          });
          votes[row.id] = voted as boolean;
        }
        setHasVoted(votes);
      } else {
        setHasVoted({});
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingList(false);
    }
  }, [publicClient, readyAddress, address]);

  useEffect(() => {
    loadElections();
  }, [loadElections, refreshKey]);

  const withSigner = async () => {
    const resolved = await signer;
    if (!resolved) {
      throw new Error('Connect your wallet to continue');
    }
    return resolved;
  };

  const handleVote = async (id: number) => {
    setMessage(null);
    setError(null);
    if (!instance || zamaLoading) {
      setError('Encryption runtime is still loading. Please wait a moment.');
      return;
    }
    const optionIndex = voteSelections[id];
    if (optionIndex === undefined) {
      setError('Select an option before voting.');
      return;
    }
    if (!isConnected || !address) {
      setError('Connect your wallet to vote.');
      return;
    }
    try {
      setActionState({ vote: id });
      const signerInstance = await withSigner();
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signerInstance);
      const encrypted = await instance.createEncryptedInput(CONTRACT_ADDRESS, address).add32(optionIndex).encrypt();
      const tx = await contract.vote(id, encrypted.handles[0], encrypted.inputProof);
      await tx.wait();
      setMessage('Vote submitted privately.');
      setDecryptedTallies((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      await loadElections();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionState({});
    }
  };

  const handleFinalize = async (id: number) => {
    setMessage(null);
    setError(null);
    try {
      setActionState({ finalize: id });
      const signerInstance = await withSigner();
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signerInstance);
      const tx = await contract.finalizeElection(id);
      await tx.wait();
      setMessage('Election finalized. Tallies are now publicly decryptable.');
      await loadElections();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionState({});
    }
  };

  const handleDecryptAndPublish = async (id: number) => {
    setMessage(null);
    setError(null);
    if (!instance) {
      setError('Encryption runtime is unavailable.');
      return;
    }
    if (!publicClient) {
      setError('Public client not available.');
      return;
    }
    try {
      setActionState({ publish: id });
      const counts = (await publicClient.readContract({
        address: CONTRACT_ADDRESS as `0x${string}`,
        abi: CONTRACT_ABI,
        functionName: 'getEncryptedCounts',
        args: [BigInt(id)],
      })) as string[];

      const decryptResult = await instance.publicDecrypt(counts);
      const tallies = counts.map((handle: string) => Number(decryptResult.clearValues[handle]));
      setDecryptedTallies((prev) => ({ ...prev, [id]: tallies }));

      const signerInstance = await withSigner();
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signerInstance);
      const tx = await contract.publishResults(id, decryptResult.abiEncodedClearValues, decryptResult.decryptionProof);
      await tx.wait();
      setMessage('Results verified on-chain.');
      await loadElections();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionState({});
    }
  };

  if (!readyAddress) {
    return (
      <div className="panel">
        <div className="panel-header">
          <p className="eyebrow">Elections</p>
          <h2>Contract not configured</h2>
          <p className="muted">Update the Sepolia contract address to start interacting.</p>
        </div>
      </div>
    );
  }

  const nowSeconds = Math.floor(Date.now() / 1000);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Elections</p>
          <h2>Live encrypted ballots</h2>
          <p className="muted">Vote with encrypted choices and reveal the tallies once the deadline hits.</p>
        </div>
        {loadingList && <span className="pill muted-pill">Refreshing...</span>}
      </div>

      {message && <div className="banner success">{message}</div>}
      {(error || zamaError) && <div className="banner error">{error || zamaError}</div>}

      {elections.length === 0 && !loadingList ? (
        <div className="empty-state">
          <h3>No elections yet</h3>
          <p>Create an election to start receiving encrypted votes.</p>
        </div>
      ) : (
        <div className="election-grid">
          {elections.map((election) => {
            const timeLeft = election.endTime - nowSeconds;
            const canFinalize = timeLeft <= 0 && !election.finalized;
            const showResults = election.publicResults.length > 0 || decryptedTallies[election.id]?.length;
            const results = election.publicResults.length > 0 ? election.publicResults : decryptedTallies[election.id];
            const voted = hasVoted[election.id];

            return (
              <div className="election-card" key={election.id}>
                <div className="card-header">
                  <div className="pill-row">
                    <span className="pill">#{election.id}</span>
                    <span className={`pill ${election.finalized ? 'pill-finalized' : 'pill-open'}`}>
                      {election.finalized ? 'Finalized' : 'Open'}
                    </span>
                    {election.resultsPublished && <span className="pill pill-success">Results on-chain</span>}
                    {voted && <span className="pill pill-muted">You voted</span>}
                  </div>
                  <h3>{election.name}</h3>
                  <p className="muted">
                    {election.finalized
                      ? 'Voting closed'
                      : timeLeft > 0
                        ? `Ends in ${formatDuration(timeLeft)}`
                        : 'Ending...'}
                  </p>
                </div>

                <div className="options">
                  {election.options.map((option, idx) => (
                    <label key={option + idx} className={`option-row ${voteSelections[election.id] === idx ? 'selected' : ''}`}>
                      <input
                        type="radio"
                        name={`choice-${election.id}`}
                        value={idx}
                        checked={voteSelections[election.id] === idx}
                        onChange={() => setVoteSelections((prev) => ({ ...prev, [election.id]: idx }))}
                        disabled={election.finalized || voted || actionState.vote === election.id}
                      />
                      <div>
                        <div className="option-name">{option}</div>
                        <div className="option-meta">Option {idx + 1}</div>
                      </div>
                    </label>
                  ))}
                </div>

                {showResults && results && (
                  <div className="results">
                    <h4>Results</h4>
                    <div className="results-grid">
                      {results.map((count, idx) => (
                        <div className="result-pill" key={`result-${election.id}-${idx}`}>
                          <span>{election.options[idx]}</span>
                          <strong>{count}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="card-actions">
                  <button
                    className="primary"
                    disabled={
                      election.finalized ||
                      voted ||
                      !isConnected ||
                      zamaLoading ||
                      actionState.vote === election.id ||
                      !instance
                    }
                    onClick={() => handleVote(election.id)}
                  >
                    {actionState.vote === election.id ? 'Submitting vote...' : 'Submit encrypted vote'}
                  </button>
                  <button
                    className="ghost"
                    disabled={!canFinalize || actionState.finalize === election.id}
                    onClick={() => handleFinalize(election.id)}
                  >
                    {actionState.finalize === election.id ? 'Finalizing...' : 'Finalize election'}
                  </button>
                  <button
                    className="secondary"
                    disabled={!election.finalized || actionState.publish === election.id}
                    onClick={() => handleDecryptAndPublish(election.id)}
                  >
                    {actionState.publish === election.id ? 'Publishing...' : 'Decrypt & publish'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function formatDuration(seconds: number) {
  if (seconds <= 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d ${hrs % 24}h`;
  if (hrs > 0) return `${hrs}h ${mins % 60}m`;
  if (mins > 0) return `${mins}m`;
  return `${seconds}s`;
}
