import { useState } from 'react';
import { Contract } from 'ethers';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import '../styles/Elections.css';

type Props = {
  onCreated: () => void;
  contractReady: boolean;
};

export function ElectionForm({ onCreated, contractReady }: Props) {
  const signer = useEthersSigner();
  const [name, setName] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [endTime, setEndTime] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addOptionField = () => {
    if (options.length < 4) {
      setOptions((prev) => [...prev, '']);
    }
  };

  const removeLastOption = () => {
    if (options.length > 2) {
      setOptions((prev) => prev.slice(0, -1));
    }
  };

  const updateOption = (index: number, value: string) => {
    setOptions((prev) => prev.map((opt, idx) => (idx === index ? value : opt)));
  };

  const resetForm = () => {
    setName('');
    setOptions(['', '']);
    setEndTime('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!contractReady) {
      setError('Contract address is not set for Sepolia.');
      return;
    }

    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setError('Connect your wallet to create an election.');
      return;
    }

    const trimmedName = name.trim();
    const trimmedOptions = options.map((opt) => opt.trim()).filter((opt) => opt.length > 0);
    if (!trimmedName) {
      setError('Please provide an election name.');
      return;
    }
    if (trimmedOptions.length < 2 || trimmedOptions.length > 4) {
      setError('Provide between 2 and 4 options.');
      return;
    }
    const timestamp = Math.floor(new Date(endTime).getTime() / 1000);
    if (!endTime || Number.isNaN(timestamp) || timestamp <= Math.floor(Date.now() / 1000) + 60) {
      setError('End time must be at least 1 minute in the future.');
      return;
    }

    try {
      setIsSubmitting(true);
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, resolvedSigner);
      const tx = await contract.createElection(trimmedName, trimmedOptions, BigInt(timestamp));
      await tx.wait();
      resetForm();
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Create</p>
          <h2>New Election</h2>
          <p className="muted">Define a title, options (2-4), and when the voting window closes.</p>
        </div>
        {!contractReady && <span className="pill pill-warning">Contract address missing</span>}
      </div>

      {error && <div className="banner error">{error}</div>}

      <form className="form-grid" onSubmit={handleSubmit}>
        <label className="field">
          <span>Election name</span>
          <input
            type="text"
            placeholder="e.g. Board member for Q2"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="field">
          <span>End time</span>
          <input
            type="datetime-local"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
          />
        </label>

        <div className="options-editor">
          <div className="options-header">
            <span>Options</span>
            <div className="option-actions">
              <button type="button" className="tiny ghost" onClick={addOptionField} disabled={options.length >= 4}>
                + Add option
              </button>
              <button type="button" className="tiny ghost" onClick={removeLastOption} disabled={options.length <= 2}>
                Remove last
              </button>
            </div>
          </div>
          <div className="options-list">
            {options.map((value, index) => (
              <input
                key={`opt-${index}`}
                type="text"
                placeholder={`Option ${index + 1}`}
                value={value}
                onChange={(e) => updateOption(index, e.target.value)}
              />
            ))}
          </div>
        </div>

        <button className="primary" type="submit" disabled={isSubmitting || !contractReady}>
          {isSubmitting ? 'Creating...' : 'Create election'}
        </button>
      </form>
    </div>
  );
}
