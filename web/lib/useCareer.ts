import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRequireAuth } from "./auth";
import {
  CAREER_PROFILE_TITLE,
  emptyProfile,
  normalizeProfile,
  readCareerAppEntry,
  readCareerProfileEntry,
  writeCareerAppEntry,
  writeCareerProfileEntry,
  type BoardSource,
  type CareerApplication,
  type CareerProfile,
  type DiscoveredJob,
  type ParsedResume,
  type ResumeSnapshot,
} from "./career";
import { useEntries, type Entry } from "./entries";
import { request, supabase } from "./supabaseClient";

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    /schema cache|does not exist|not found/i.test(error.message ?? "")
  );
}

export async function careerRequest(
  action:
    | "discover"
    | "tailor"
    | "parse-resume"
    | "pdf"
    | "questions"
    | "transcript"
    | "answer-questions",
  payload: object,
) {
  const post = () =>
    fetch("/api/career/" + action, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "x-homebase": "1" },
      body: JSON.stringify(payload),
    });
  let response = await post();
  if (response.status === 401 && (await request({ action: "session" })).ok)
    response = await post();
  return response;
}

export function useCareer() {
  const { userId, loading: authLoading } = useRequireAuth();
  const client = useQueryClient();
  const legacy = useEntries("career");
  const usingFallback = useRef(false);

  const profileKey = ["career", userId, "profile"];
  useEffect(() => {
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ["career", userId, "profile"] });
    };
    window.addEventListener("homebase-bank-saved", refresh);
    const refreshJobs = () => {
      void client.invalidateQueries({ queryKey: ["career", userId, "applications"] });
    };
    window.addEventListener("homebase-application-recorded", refreshJobs);
    return () => {
      window.removeEventListener("homebase-bank-saved", refresh);
      window.removeEventListener("homebase-application-recorded", refreshJobs);
    };
  }, [client, userId]);
  const appsKey = ["career", userId, "applications"];

  const guard = useQuery({
    queryKey: ["career", userId, "employer-blocks"],
    enabled: !!userId,
    refetchOnMount: "always",
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.from("career_discovery")
        .select("employer_blocks").eq("user_id",userId!).maybeSingle();
      if (error) throw error;
      return (data?.employer_blocks ?? []) as string[];
    },
  });
  const resumeAI = useQuery<"posting" | "off" | "profile">({
    queryKey: ["career", userId, "resume-ai"],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await careerRequest("tailor", {action:"availability"});
      if(!res.ok)throw Error("Could not check résumé generation settings");
      const {mode}=await res.json();
      return mode==="profile"?"profile":mode==="posting"?"posting":"off";
    },
  });

  const profileQuery = useQuery<CareerProfile>({
    queryKey: profileKey,
    enabled: !!userId,
    queryFn: async () => {
      if (!usingFallback.current) {
        const { data, error } = await supabase
          .from("career_profiles")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle();
        if (!error) {
          return normalizeProfile(
            data as Partial<CareerProfile> | null,
            userId!,
          );
        }
        if (!isMissingTable(error)) throw error;
        usingFallback.current = true;
      }

      const { data: entry, error: fbErr } = await supabase
        .from("workspace_entries")
        .select("id,title,details")
        .eq("user_id", userId)
        .eq("section", "career")
        .eq("title", CAREER_PROFILE_TITLE)
        .maybeSingle();
      if (fbErr) throw fbErr;
      return readCareerProfileEntry(
        (entry as { details?: string } | null)?.details,
        userId!,
      );
    },
  });

  const appsQuery = useQuery<CareerApplication[]>({
    queryKey: appsKey,
    refetchInterval: 60_000,
    enabled: !!userId,
    queryFn: async () => {
      if (!usingFallback.current) {
        const { data, error } = await supabase
          .from("career_applications")
          .select("*")
          .eq("user_id", userId)
          .order("last_activity_at", { ascending: false });
        if (!error) {
          return (data ?? []) as CareerApplication[];
        }
        if (!isMissingTable(error)) throw error;
        usingFallback.current = true;
      }

      const { data: rows, error: fbErr } = await supabase
        .from("workspace_entries")
        .select("id,title,details,stage,created_at")
        .eq("user_id", userId)
        .eq("section", "career")
        .order("id", { ascending: false });
      if (fbErr) throw fbErr;
      return ((rows ?? []) as Entry[])
        .map((r) => readCareerAppEntry(r, userId!))
        .filter((a): a is CareerApplication => a !== null)
        .sort((a, b) =>
          b.last_activity_at.localeCompare(a.last_activity_at),
        );
    },
  });

  const saveProfile = useMutation({
    mutationKey: ["career", userId, "profile-save"],
    mutationFn: async (next: CareerProfile) => {
      if (!userId) throw new Error("Signed out");
      const normalized = normalizeProfile(
        { ...next, updated_at: new Date().toISOString() },
        userId,
      );

      if (!usingFallback.current) {
        const { data, error } = await supabase
          .from("career_profiles")
          .upsert(normalized, { onConflict: "user_id" })
          .select("*")
          .single();
        if (!error) {
          return normalizeProfile(data as Partial<CareerProfile>, userId);
        }
        if (!isMissingTable(error)) throw error;
        usingFallback.current = true;
      }

      const details = writeCareerProfileEntry(normalized);
      if (details.length > 30000) {
        throw new Error("Profile exceeds workspace entry storage limit.");
      }
      const { data: existing, error: checkErr } = await supabase
        .from("workspace_entries")
        .select("id")
        .eq("user_id", userId)
        .eq("section", "career")
        .eq("title", CAREER_PROFILE_TITLE)
        .maybeSingle();
      if (checkErr) throw checkErr;

      const row = {
        user_id: userId,
        section: "career",
        title: CAREER_PROFILE_TITLE,
        stage: "Saved",
        details,
      };
      const req = existing?.id
        ? supabase
            .from("workspace_entries")
            .update(row)
            .eq("id", existing.id)
            .eq("user_id", userId)
        : supabase.from("workspace_entries").insert(row);
      const { error: saveErr } = await req.select("id").single();
      if (saveErr) throw saveErr;
      return normalized;
    },
    onSuccess: (saved) => {
      client.setQueryData(profileKey, saved);
      toast.success("Experience bank saved.");
    },
    onError: () => toast.error("Couldn’t save career profile."),
  });

  const saveApp = useMutation({
    mutationKey: ["career", userId, "app-save"],
    mutationFn: async (
      draft: Omit<CareerApplication, "id" | "user_id"> & { id?: number },
    ) => {
      if (!userId) throw new Error("Signed out");
      const now = new Date().toISOString();
      const cleanApp = {
        legacy_entry_id: draft.legacy_entry_id ?? null,
        company: draft.company.trim(),
        role: draft.role.trim(),
        status: draft.status,
        source: draft.source || "Manual",
        external_job_id: draft.external_job_id ?? null,
        job_url: draft.job_url ?? "",
        location: draft.location ?? "",
        remote_type: draft.remote_type ?? "",
        salary_min: draft.salary_min ?? null,
        salary_max: draft.salary_max ?? null,
        salary_currency: draft.salary_currency || "USD",
        job_description: draft.job_description ?? "",
        fit_score: draft.fit_score ?? null,
        fit_reasons: draft.fit_reasons ?? [],
        applied_at: draft.applied_at ?? null,
        last_activity_at: draft.last_activity_at || now,
        stage_history: draft.stage_history ?? [],
        resume_snapshot: draft.resume_snapshot ?? null,
        cover_letter: draft.cover_letter ?? "",
        qa_answers: draft.qa_answers ?? [],
        notes: draft.notes ?? "",
        gmail_thread_id: draft.gmail_thread_id ?? null,
        last_email_at: draft.last_email_at ?? null,
      };

      if (!usingFallback.current) {
        const row = {
          user_id: userId,
          ...cleanApp,
          updated_at: now,
        };
        const req =
          draft.id && draft.id > 0
            ? supabase
                .from("career_applications")
                .update(row)
                .eq("id", draft.id)
                .eq("user_id", userId)
            : supabase.from("career_applications").insert(row);
        const { data, error } = await req.select("*").single();
        if (!error) return data as CareerApplication;
        if (!isMissingTable(error)) throw error;
        usingFallback.current = true;
      }

      const encoded = writeCareerAppEntry(cleanApp);
      const row = {
        user_id: userId,
        section: "career",
        title: encoded.title,
        stage: encoded.stage,
        details: encoded.details,
      };
      const req =
        draft.id && draft.id > 0
          ? supabase
              .from("workspace_entries")
              .update(row)
              .eq("id", draft.id)
              .eq("user_id", userId)
          : supabase.from("workspace_entries").insert(row);
      const { data, error: saveErr } = await req
        .select("id,title,details,stage,created_at")
        .single();
      if (saveErr) throw saveErr;
      return readCareerAppEntry(data as Entry, userId)!;
    },
    onSuccess: (saved) => {
      client.setQueryData<CareerApplication[]>(appsKey, (prev = []) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists
          ? prev.map((a) => (a.id === saved.id ? saved : a))
          : [saved, ...prev];
      });
    },
    onError: () => toast.error("Couldn’t save application."),
  });

  const deleteApp = useMutation({
    mutationKey: ["career", userId, "app-delete"],
    mutationFn: async (id: number) => {
      if (!userId) throw new Error("Signed out");
      if (!usingFallback.current) {
        const { error } = await supabase
          .from("career_applications")
          .delete()
          .eq("id", id)
          .eq("user_id", userId);
        if (!error) return id;
        if (!isMissingTable(error)) throw error;
        usingFallback.current = true;
      }
      const { error: fbErr } = await supabase
        .from("workspace_entries")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      if (fbErr) throw fbErr;
      return id;
    },
    onSuccess: (id) => {
      client.setQueryData<CareerApplication[]>(appsKey, (prev = []) =>
        prev.filter((a) => a.id !== id),
      );
      toast.success("Application deleted.");
    },
    onError: () => toast.error("Couldn’t delete application."),
  });

  async function discoverJobs(
    boards: BoardSource[],
    profile: CareerProfile,
    region?: string, focus?:string,
  ): Promise<{ jobs: DiscoveredJob[]; stats: import("@/lib/dailyDiscovery").ScanStats; errors: string[] }> {
    const resp = await careerRequest("discover", { boards, profile, region,focus, employerBlocks: guard.data });
    if (!resp.ok) throw new Error("Discovery failed");
    return (await resp.json()) as { jobs: DiscoveredJob[]; stats: import("@/lib/dailyDiscovery").ScanStats; errors: string[] };
  }

  async function tailorResume(
    job: { company: string; role: string; description: string },
    profile: CareerProfile,
    version: number,
    aiMode: "off"|"posting"|"profile" = "off",
  ): Promise<{ snapshot: ResumeSnapshot; aiUsed: boolean }> {
    const resp = await careerRequest("tailor", { job, profile, version, aiMode });
    if (!resp.ok) throw new Error("Tailoring failed");
    return (await resp.json()) as { snapshot: ResumeSnapshot; aiUsed: boolean };
  }

  async function parseResume(input: {
    text?: string;
    pdfBase64?: string;
  }): Promise<{
    parsed: ParsedResume;
    aiUsed: boolean;
    extractedText?: string;
  }> {
    const resp = await careerRequest("parse-resume", input);
    const data = (await resp.json()) as {
      parsed?: ParsedResume;
      aiUsed?: boolean;
      extractedText?: string;
      error?: string;
    };
    if (!resp.ok || !data.parsed) {
      throw new Error(data.error || "Could not parse resume");
    }
    return {
      parsed: data.parsed,
      aiUsed: Boolean(data.aiUsed),
      extractedText: data.extractedText,
    };
  }

  const profile = profileQuery.data ?? emptyProfile(userId ?? "");
  const applications = appsQuery.data ?? [];
  const legacyItems = legacy.items.filter(
    (item) =>
      item.title !== CAREER_PROFILE_TITLE &&
      !item.details.startsWith("homebase:career:") &&
      !applications.some((app) => app.legacy_entry_id === item.id),
  );

  return {
    userId,
    aiMode: resumeAI.data ?? "off",
    employerBlocks: guard.data ?? [],
    loading: guard.isPending || authLoading || profileQuery.isPending || appsQuery.isPending,
    isError: guard.isError || profileQuery.isLoadingError || appsQuery.isLoadingError,
    refetch: () => {
      void guard.refetch();
      void profileQuery.refetch();
      void appsQuery.refetch();
    },
    profile,
    applications,
    legacyItems,
    saveProfile,
    saveApp,
    deleteApp,
    discoverJobs,
    tailorResume,
    parseResume,
  };
}
