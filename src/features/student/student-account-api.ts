import { nodusApiRequest } from "@/lib/api/nodus-api-client";
import { isMeResponse, type MeResponse } from "@/lib/contracts/nodus-api";

/** Perfil canônico do aluno para a folha Conta/Perfil (GET /api/me via BFF). */
export function fetchStudentAccountMe(signal?: AbortSignal): Promise<MeResponse> {
  return nodusApiRequest("me", isMeResponse, { signal });
}
