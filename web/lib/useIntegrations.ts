import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { IntegrationStatus } from "./credentialsServer";
import { request } from "./supabaseClient";

async function callIntegrations(
  payload: object,
  signal?: AbortSignal,
): Promise<IntegrationStatus> {
  const post = () =>
    fetch("/api/integrations", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json", "X-Homebase": "1" },
      body: JSON.stringify(payload),
    });
  let response = await post();
  if (
    response.status === 401 &&
    (await request({ action: "session" }, signal)).ok
  ) {
    response = await post();
  }
  const body = (await response.json().catch(() => ({}))) as IntegrationStatus & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || "Could not update integration settings.");
  }
  return body;
}

export function useIntegrations(owner: string | null) {
  const client = useQueryClient();
  const key = ["integrations", owner] as const;

  const query = useQuery<IntegrationStatus>({
    queryKey: key,
    enabled: Boolean(owner),
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      callIntegrations({ action: "status", owner }, signal),
  });

  const refreshDependents = (provider: "plaid" | "gemini") => {
    if (provider === "plaid") {
      void client.invalidateQueries({ queryKey: ["banks", owner] });
    } else {
      void client.invalidateQueries({
        queryKey: ["career", owner, "resume-ai"],
      });
    }
  };

  const savePlaid = useMutation({
    mutationFn: (input: {
      client_id: string;
      secret: string;
      redirect?: string;
    }) =>
      callIntegrations({
        action: "save",
        provider: "plaid",
        owner,
        mode: "production",
        ...input,
      }),
    onSuccess: (status) => {
      client.setQueryData(key, status);
      refreshDependents("plaid");
    },
  });

  const deletePlaid = useMutation({
    mutationFn: () =>
      callIntegrations({ action: "delete", provider: "plaid", owner }),
    onSuccess: (status) => {
      client.setQueryData(key, status);
      refreshDependents("plaid");
    },
  });

  const saveGemini = useMutation({
    mutationFn: (input: {
      api_key: string;
      mode: "posting" | "profile";
      model?: string;
    }) =>
      callIntegrations({
        action: "save",
        provider: "gemini",
        owner,
        ...input,
      }),
    onSuccess: (status) => {
      client.setQueryData(key, status);
      refreshDependents("gemini");
    },
  });

  const deleteGemini = useMutation({
    mutationFn: () =>
      callIntegrations({ action: "delete", provider: "gemini", owner }),
    onSuccess: (status) => {
      client.setQueryData(key, status);
      refreshDependents("gemini");
    },
  });

  return {
    query,
    status: query.data,
    savePlaid,
    deletePlaid,
    saveGemini,
    deleteGemini,
  };
}
