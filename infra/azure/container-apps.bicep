// ============================================================================
// VZ Shares (shares.vz.gay) — Azure for Students ($100) Container Apps Bicep
// Deploys scale-to-zero (`minReplicas: 0`) fan-out container using free GHCR
// (no $5/mo ACR cost), region-compliant with Azure for Students policy.
// ============================================================================

@description('Azure region compliant with Azure for Students (sys.regionrestriction)')
param location string = 'indonesiacentral'

@description('GitHub owner hosting the container package in ghcr.io')
param githubOwner string = 'nabhan-rp'

@description('GitHub repository name hosting the container package')
param githubRepo string = 'vzshares'

@description('Container image tag on ghcr.io')
param imageTag string = 'latest'

@description('Shared Bearer secret verifying requests from Cloudflare Worker')
@secure()
param fanoutWorkerSecret string

@description('Optional GitHub PAT if the GHCR package is private')
@secure()
param ghcrToken string = ''

@description('Optional existing Container Apps Managed Environment ID in the same region (reuses existing env to satisfy Azure for Students 1-env-per-region quota)')
param existingContainerEnvId string = ''

var namePrefix = 'vzshares'
var usePrivateGhcr = !empty(ghcrToken)
var reuseExistingEnv = !empty(existingContainerEnvId)
var ghcrImage = 'ghcr.io/${toLower(githubOwner)}/${toLower(githubRepo)}-fanout:${imageTag}'

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = if (!reuseExistingEnv) {
  name: '${namePrefix}-logs'
  location: location
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 30
    workspaceCapping: {
      dailyQuotaGb: json('0.1')
    }
  }
}

resource containerEnv 'Microsoft.App/managedEnvironments@2024-03-01' = if (!reuseExistingEnv) {
  name: '${namePrefix}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logAnalytics.properties.customerId
        sharedKey: logAnalytics.listKeys().primarySharedKey
      }
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource fanoutApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${namePrefix}-fanout'
  location: location
  properties: {
    managedEnvironmentId: reuseExistingEnv ? existingContainerEnvId : containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      secrets: usePrivateGhcr
        ? [
            { name: 'azure-fanout-secret', value: fanoutWorkerSecret }
            { name: 'ghcr-token', value: ghcrToken }
          ]
        : [
            { name: 'azure-fanout-secret', value: fanoutWorkerSecret }
          ]
      registries: usePrivateGhcr
        ? [
            {
              server: 'ghcr.io'
              username: toLower(githubOwner)
              passwordSecretRef: 'ghcr-token'
            }
          ]
        : null
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
      }
    }
    template: {
      containers: [
        {
          name: 'vzshares-fanout'
          image: ghcrImage
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
          env: [
            { name: 'PORT', value: '8080' }
            { name: 'ALLOW_CF_INTERNAL_CONTAINER', value: '0' }
            { name: 'AZURE_FANOUT_WORKER_SECRET', secretRef: 'azure-fanout-secret' }
          ]
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/health', port: 8080 }
              initialDelaySeconds: 2
              periodSeconds: 5
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 4
        rules: [
          {
            name: 'http-concurrency'
            http: {
              metadata: {
                concurrentRequests: '2'
              }
            }
          }
        ]
      }
    }
  }
}

output fanoutWorkerUrl string = 'https://${fanoutApp.properties.configuration.ingress.fqdn}'
