import { BadgeCheck, CircleCheckBig, OctagonX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { encode } from 'uqr';
import { DocAdmin } from '@/components/docs/DocAdmin';
import { DocExport } from '@/components/docs/DocExport';
import { Paper } from '@/components/docs/Paper';
import { getCurrentUser } from '@/lib/auth';
import { docFonts } from '@/lib/doc-fonts';
import { buildDoc, docTitle, draftValues, fmtCode, normCode, sanitizeDraft, SECTIONS, type StampId } from '@/lib/docs';
import { siteOrigin } from '@/lib/discord';
import { needsEmail } from '@/lib/guard';
import { getDocument } from '@/lib/queries';
import { can } from '@/lib/staff';

type Params = { params: Promise<{ code: string }> };

async function load(raw: string) {
  const code = normCode(raw);
  if (!code) return null;
  const row = await getDocument(code);
  const draft = row && sanitizeDraft(row.data);
  return row && draft ? { row, draft, doc: buildDoc(draft.tpl, draftValues(draft)) } : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const hit = await load((await params).code);
  if (!hit) return { title: 'Документ не найден', robots: { index: false } };
  return {
    title: `${hit.row.revoked ? 'Отозван: ' : ''}${hit.row.title}`,
    description: `Реестр документов SHADER · № ${fmtCode(hit.row.code)}`,
    robots: { index: false, follow: false },
  };
}

export default async function RegistryDocPage({ params }: Params) {
  const hit = await load((await params).code);
  if (!hit) notFound();
  const { row, draft, doc } = hit;
  const url = `${await siteOrigin()}/d/${row.code}`;
  const qr = encode(url, { ecc: 'M', border: 0 }).data;
  const me = await getCurrentUser();
  const member = !!me && !(await needsEmail(me));
  const isAuthor = member && me!.id === row.authorId;
  const moderator = member && can(me!.staffLevel, 'deleteContent');
  const revoked = !!row.revoked;
  const executed = !revoked && row.executed;
  // Исполненный документ перерисовывается с печатью «ИСПОЛНЕНО».
  const stamps: StampId[] = executed && !draft.stamps.includes('executed') ? [...draft.stamps, 'executed'] : draft.stamps;
  const section = row.section ? SECTIONS[row.section as keyof typeof SECTIONS] : null;

  return (
    <div className={`page ${docFonts}`}>
      <div className="page-head">
        <h1 className="h-page">Реестр документов</h1>
      </div>

      <section className={`verify verify--${revoked ? 'bad' : executed ? 'done' : 'ok'}`} aria-live="polite">
        {revoked ? <OctagonX size={28} aria-hidden="true" /> : executed ? <CircleCheckBig size={28} aria-hidden="true" /> : <BadgeCheck size={28} aria-hidden="true" />}
        <div>
          <p className="verify__title">{revoked ? 'Документ отозван' : executed ? 'Документ подлинный · исполнено' : 'Документ подлинный'}</p>
          <p className="verify__text">
            {docTitle(doc)}
            {doc.sub ? ` ${doc.sub}` : ''} · № в реестре {fmtCode(row.code)}
            {row.server && (
              <>
                {' '}· <Link className="ulink" href={`/laws/ogp/registry?s=${encodeURIComponent(row.server)}${row.section ? `&sec=${row.section}` : ''}`}>{row.server}{section ? ` — ${section}` : ''}</Link>
              </>
            )}
            <br />
            Внесён {row.created}
            {member && row.authorNick ? (
              <>
                {' '}· <Link className="ulink" href={`/u/${row.authorNick}`}>{row.authorNick}</Link>
              </>
            ) : (
              ' участником SHADER'
            )}
            {revoked && ` · отозван ${row.revoked}`}
            {executed && (
              <>
                <br />
                Исполнено {executed.at}
                {member && executed.by ? ` · отметил ${executed.by}` : ''}
                {executed.note ? ` · ${executed.note}` : ''}
              </>
            )}
          </p>
        </div>
      </section>

      <div className="docview">
        <Paper doc={doc} style={draft.style} stamps={stamps} sig={draft.sig} sigImage={row.signature} code={row.code} qr={qr} verifyUrl={url} revoked={revoked} layout={draft.layout} uid="reg" holes="blank" />
        <DocExport
          paper={{ doc, style: draft.style, stamps, sig: draft.sig, sigImage: row.signature, code: row.code, qr, verifyUrl: url, revoked, layout: draft.layout }}
          filename={`${docTitle(doc)} ${fmtCode(row.code)}`}
        />
        {(isAuthor || moderator) && <DocAdmin code={row.code} canRevoke={!revoked} canDelete={moderator} executed={revoked ? null : !!executed} />}
        <p className="small muted">
          Документ ролевой игры, внесён в реестр SHADER. Если QR-код на листе ведёт не сюда или номер не находится — документ поддельный.
        </p>
      </div>
    </div>
  );
}
