export interface CloudIdentity {
  provider: 'aws' | 'azure' | 'gcp';
  accountId: string;
  principalId: string;
  arnOrResourceId: string;
  credentialSource: string;
  endpointMode: 'emulator' | 'cloud';
  endpointUrl?: string;
  assumedRoleArn?: string;
  verifiedAt: string;
}

export interface CloudIdentityProvider {
  readonly providerName: 'aws' | 'azure' | 'gcp';
  getCallerIdentity(): Promise<CloudIdentity>;
}
