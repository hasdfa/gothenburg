export type MesaErrorCode =
  | "INVALID_API_URL"
  | "INVALID_OPTIONS"
  | "MISSING_API_KEY"
  | "MISSING_WEBHOOK_SECRET"
  | "ORG_RESOLUTION_FAILED"
  | "WEBHOOK_VERIFICATION_FAILED"

export class MesaError extends Error {
  readonly code: MesaErrorCode

  constructor(code: MesaErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "MesaError"
    this.code = code
  }
}

export class MissingApiKeyError extends MesaError {
  constructor(envVar = "MESA_API_KEY") {
    super("MISSING_API_KEY", `Missing API key. Pass \`apiKey\` or set \`${envVar}\` in your environment.`)
    this.name = "MissingApiKeyError"
  }
}

export class InvalidApiUrlError extends MesaError {
  constructor(apiUrl: string) {
    super("INVALID_API_URL", `Invalid API URL: ${apiUrl}`)
    this.name = "InvalidApiUrlError"
  }
}

export class InvalidOptionsError extends MesaError {
  constructor(message: string) {
    super("INVALID_OPTIONS", message)
    this.name = "InvalidOptionsError"
  }
}

export class OrgResolutionError extends MesaError {
  constructor(message: string, options?: ErrorOptions) {
    super("ORG_RESOLUTION_FAILED", message, options)
    this.name = "OrgResolutionError"
  }
}

export class MesaWebhookVerificationError extends MesaError {
  constructor(message: string, options?: ErrorOptions) {
    super("WEBHOOK_VERIFICATION_FAILED", message, options)
    this.name = "MesaWebhookVerificationError"
  }
}

export class MissingWebhookSecretError extends MesaError {
  constructor() {
    super("MISSING_WEBHOOK_SECRET", "Missing webhook secret. Pass `webhookSecret` to the Mesa constructor.")
    this.name = "MissingWebhookSecretError"
  }
}

export class MesaApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: Record<string, unknown>

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>, options?: ErrorOptions) {
    super(message, options)
    this.name = "MesaApiError"
    this.status = status
    this.code = code
    this.details = details
  }
}

export const isMesaApiError = (error: unknown): error is MesaApiError => error instanceof MesaApiError
