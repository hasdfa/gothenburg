"use client"

import useSWR from "swr"
import { API, type Provider, type CreateProviderRequest, type UpdateProviderRequest } from "@gothenburg/protocol"
import { fetcher, apiPost, apiPatch, apiDelete } from "@/lib/api"

export function useProviders() {
  const { data, error, isLoading, mutate } = useSWR<Provider[]>(API.providers.list.path, fetcher)

  const createProvider = async (req: CreateProviderRequest) => {
    const provider = await apiPost<Provider>(API.providers.create.path, req)
    mutate()
    return provider
  }

  const updateProvider = async (id: string, req: UpdateProviderRequest) => {
    const url = API.providers.update.path.replace(":id", id)
    const provider = await apiPatch<Provider>(url, req)
    mutate()
    return provider
  }

  const deleteProvider = async (id: string) => {
    const url = API.providers.delete.path.replace(":id", id)
    await apiDelete(url)
    mutate()
  }

  return {
    providers: data ?? [],
    error,
    isLoading,
    mutate,
    createProvider,
    updateProvider,
    deleteProvider,
  }
}
