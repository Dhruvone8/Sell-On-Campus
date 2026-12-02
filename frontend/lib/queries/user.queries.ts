"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { API_URL } from "@/lib/constants";
import { fetchApiJson } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/lib/stores/auth.store";
import type { UserProfile } from "@/lib/types";

export function useMyProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users.me(),
    queryFn: async () => {
      const data = await fetchApiJson<{ user: UserProfile }>(
        `${API_URL}/api/users/me`
      );
      return data.user;
    },
    enabled,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (formData: FormData) => {
      return fetchApiJson<{ message: string; user: UserProfile }>(
        `${API_URL}/api/users/me`,
        {
          method: "PATCH",
          body: formData,
        }
      );
    },
    onMutate: async () => {
      const sessionGen = useAuthStore.getState().sessionGeneration;
      await queryClient.cancelQueries({ queryKey: queryKeys.users.me() });
      return { sessionGen };
    },
    onSuccess: async (data, _variables, context) => {
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      await queryClient.cancelQueries({ queryKey: queryKeys.users.me() });
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      if (data.user) {
        queryClient.setQueryData(queryKeys.users.me(), data.user);
      }
    },
  });
}
