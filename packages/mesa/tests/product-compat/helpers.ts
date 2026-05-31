import { createTestMesa } from "../helpers.js"
import { inScopeProductCapabilities, productCapabilityById } from "./intent.js"

export type ProductCapabilityResult = {
  capabilityId: string
  passed: boolean
  details?: string
}

export const b64 = (value: string | Uint8Array) => Buffer.from(value).toString("base64")

const formatError = (error: unknown) => {
  if (error instanceof Error) {
    return error.stack?.split("\n").slice(0, 4).join("\n") ?? error.message
  }

  return String(error)
}

export const captureCapability = async (
  capabilityId: string,
  run: () => Promise<void>,
): Promise<ProductCapabilityResult> => {
  try {
    await run()
    return { capabilityId, passed: true }
  } catch (error) {
    return {
      capabilityId,
      passed: false,
      details: formatError(error),
    }
  }
}

export const withTestMesa = async <T>(run: (context: Awaited<ReturnType<typeof createTestMesa>>) => Promise<T>) => {
  const context = await createTestMesa()

  try {
    return await run(context)
  } finally {
    await context.close()
  }
}

export const invokeJson = async <T = unknown>(
  mesa: { handleRequest(request: Request): Promise<Response> },
  request: Request,
) => {
  const response = await mesa.handleRequest(request)
  const rawBody = await response.text()
  const body = rawBody ? JSON.parse(rawBody) as T : null
  return { response, body }
}

export const scoreProductCompatibility = (results: ProductCapabilityResult[]) => {
  const resultById = new Map(results.map((result) => [result.capabilityId, result]))
  const breakdown = inScopeProductCapabilities.map((capability) => {
    const result = resultById.get(capability.id)
    return {
      ...capability,
      passed: result?.passed ?? false,
      details: result?.details,
    }
  })

  const totalWeight = breakdown.reduce((sum, capability) => sum + capability.weight, 0)
  const passedWeight = breakdown.reduce((sum, capability) => sum + (capability.passed ? capability.weight : 0), 0)
  const percent = Number(((passedWeight / totalWeight) * 100).toFixed(2))

  return {
    totalWeight,
    passedWeight,
    percent,
    breakdown,
  }
}

export const formatProductCompatibility = (scorecard: ReturnType<typeof scoreProductCompatibility>) => {
  const lines = [
    `Product compatibility score: ${scorecard.percent}% (${scorecard.passedWeight}/${scorecard.totalWeight})`,
  ]

  for (const capability of scorecard.breakdown) {
    lines.push(`${capability.passed ? "PASS" : "FAIL"} ${capability.id} [${capability.weight}] - ${capability.title}`)
    if (capability.details) {
      lines.push(capability.details)
    }
  }

  return lines.join("\n")
}

export const emitProductCompatibilityReport = (scorecard: ReturnType<typeof scoreProductCompatibility>) => {
  console.info(`\n${formatProductCompatibility(scorecard)}`)
}

export const requireCapability = (capabilityId: string) => {
  const capability = productCapabilityById.get(capabilityId)
  if (!capability) {
    throw new Error(`Unknown product capability: ${capabilityId}`)
  }

  return capability
}
