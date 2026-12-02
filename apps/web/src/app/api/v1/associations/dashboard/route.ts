import { OPERATORS, route } from "@/server/http";
import { associationDashboard } from "@/server/services/control";

export const GET = route(OPERATORS, async ({ user }) => associationDashboard(user));
