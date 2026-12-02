import { z } from "zod";
import { body, route, PERSONAL } from "@/server/http";
import { updatePreferences } from "@/server/services/personal";

export const PATCH = route(PERSONAL, async ({ user, req }) => {
  const b = await body(req, z.object({
    contactPreference: z.enum(["telefono", "testo", "indifferente"]).optional(),
    preferredTimeBand: z.enum(["mattina", "pomeriggio", "sera", "dopo_18", "indifferente"]).nullish(),
    language: z.string().min(2).max(5).optional(),
    simplifiedCommunication: z.boolean().optional(),
    communicationNeeds: z.array(z.enum(["parlare_lentamente", "frasi_brevi", "preferisce_testo", "ripetere_le_informazioni", "mediatore_linguistico"])).optional(),
    doNotContact: z.boolean().optional(),
  }));
  return updatePreferences(user, b);
});
