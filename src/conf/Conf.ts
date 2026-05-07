
export interface Conf {
  env: string
  buildVersion: string
  testMode: boolean
  telemetry: {
    defaultTimeoutMillis: number
    namespace: string
    logObjectTruncateSize: number
    debugPromises: boolean
    logPayloads: boolean
    maxOpenPromises?: number
    levels: {
      info: boolean
      warn: boolean
      debug: boolean
      error: boolean
    }
  }
  pagination: {
    defaultLimit: number
    maxLimit: number
  }
  publisher: {
    publisherType: "local" | "azure"
    local: {
      path: string
    }
  },
  aws: {
    region: string
    dynamoDB: {
      tableName: string
    }
  }
  sqlServer: {
    maxQueryParams: number
    maxDefaultEntries: number
  },
  auth: {
    headerName: string
    ignoreExpired: boolean
    auth0?: {
      certFilePath: string
    }
    entra?: {
      tenantId: string
      clientId: string
      clientSecret: string
      endpoint: string
    };
    s2saud?: string
  };
  azure?: {
    clientPoolSize: number
    subscriptionID: string
    resourceGroup: string
    storage: {
      accountName: string
      containerName: string
    }
    deployment: {
      slot: string
    }
  }
  zoom?: {
    clientId: string
    clientSecret: string
    accountId: string
    authBaseUrl: string
    baseUrl: string
  }
  rxjs: {
    defaultBufferCount: number
  }
  features: Record<string, any>
}
