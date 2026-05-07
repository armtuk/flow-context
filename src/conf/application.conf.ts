import { buildVersion } from "../lib/build-version.ts";
import { Conf } from "./Conf.ts"

export const conf: Conf = {
  env: process.env.ENV || "dev",
  buildVersion: buildVersion,
  testMode: false,
  telemetry: {
    defaultTimeoutMillis: 1800000,
    namespace: "Aquarius/API/Service",
    logObjectTruncateSize: 16384,
    debugPromises: true,
    logPayloads: true,
    maxOpenPromises: 4000,
    levels: {
      info: true,
      warn: true,
      debug: true,
      error: true
    }
  },
  aws: {
    region: "us-west-2",
    dynamoDB: {
      tableName: `Aquarius_${process.env.ENV}`
    }
  },
  auth: {
    headerName: "Authorization",
    ignoreExpired: true,
    s2saud: "https://aquarius.plexq.org/api"
  },
  pagination: {
    defaultLimit: 50,
    maxLimit: 1000
  },
  publisher: {
    publisherType: "local",
    local: {
      path: "./published_content"
    }
  },
  sqlServer: {
    maxQueryParams: 900,
    maxDefaultEntries: 900
  },
  rxjs: {
    defaultBufferCount: 20
  },
  features: {
    binance: {
      apiKey: "QpqFrVvjuBz4CLpIA7sK751NNLpjVdI4qQ5KasTK7JbgO9F9wiQi3KCLVgDUzYzi",
      secretKey: "y57pBp3SMIXlEmQoUiDWA6IvIaokCjZvQPwSofuFgjnblZFavIXwbyVqc0u0eo3x"
    }
  }
};
