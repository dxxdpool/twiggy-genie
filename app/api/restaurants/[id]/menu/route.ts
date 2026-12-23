import { getDb } from "@/lib/db/client";
import { requireUser, route } from "@/lib/http";
import { getMenu } from "@/lib/services/catalogue";

// [id] in the folder name matches anything: /api/restaurants/R001/menu gives id "R001".
export const GET = route(async (request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request);
  const { id } = await params;
  return Response.json(await getMenu(getDb(), user, id));
});
