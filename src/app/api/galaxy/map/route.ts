import { route } from '@/lib/galaxy/http';
import { mapView } from '@/lib/galaxy/rules';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Карта одна на все миры: сектора, станции, поля, трассы и справочник. */
export const GET = route(async () => ({ ok: true, map: mapView() }));
