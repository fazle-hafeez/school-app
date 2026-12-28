import * as Network from 'expo-network';

export async function isOffline() {
  const net = await Network.getNetworkStateAsync();
  return net.isConnected === false || net.isInternetReachable === false;
}