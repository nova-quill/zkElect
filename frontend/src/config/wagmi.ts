import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'zkElect',
  projectId: 'a94f6f6acb304e7397b5fa0b20f67dc1',
  chains: [sepolia],
  ssr: false,
});
