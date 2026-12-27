-- Патшаның тапсырмасы (2026-12-27): сынақтан қалған «юдлль» мекемесі мен «Тауық шаурмасы» жазылымы өшіріледі. Тек осы екеуі, дәл slug бойынша.
-- Алдымен жасырылады (мекеме closed, жазылым paused: каталогта, іздеуде, картада жоқ, сатылмайды). Сосын толық өшіріледі.
-- Бірдеңе байланған болса (пакет, төлем, чек, пікір) — дерекқор өшіртпейді, сонда жасырылған күйі қалады, орнату тоқтамайды.
DO $$
DECLARE o uuid; v uuid;
BEGIN
  SELECT id INTO o FROM app.offers WHERE slug = 'tauyq-shaurmasy-1770';
  IF o IS NOT NULL THEN
    UPDATE app.offers SET status = 'paused', promoted = false WHERE id = o;
    BEGIN
      DELETE FROM app.favorites WHERE offer_id = o;
      DELETE FROM app.offer_waits WHERE offer_id = o;
      DELETE FROM app.qr_sessions WHERE offer_id = o;
      DELETE FROM app.offers WHERE id = o;
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
  END IF;

  SELECT id INTO v FROM app.venues WHERE slug = 'yudll-1797';
  IF v IS NOT NULL THEN
    UPDATE app.venues SET status = 'closed' WHERE id = v;
    BEGIN
      -- Өтініштің өзі мен құжаттары қалады, тек мекемеден ажыратылады
      UPDATE app.venue_applications SET venue_id = NULL WHERE venue_id = v;
      DELETE FROM app.qr_sessions WHERE branch_id IN (SELECT id FROM app.branches WHERE venue_id = v);
      DELETE FROM app.sticker_scans WHERE branch_id IN (SELECT id FROM app.branches WHERE venue_id = v);
      DELETE FROM app.favorites WHERE offer_id IN (SELECT id FROM app.offers WHERE venue_id = v);
      DELETE FROM app.offer_waits WHERE offer_id IN (SELECT id FROM app.offers WHERE venue_id = v);
      DELETE FROM app.offers WHERE venue_id = v;
      DELETE FROM app.staff_invites WHERE venue_id = v;
      DELETE FROM app.venue_staff WHERE venue_id = v;
      DELETE FROM app.venue_follows WHERE venue_id = v;
      DELETE FROM app.venue_feedback WHERE venue_id = v;
      DELETE FROM app.venue_notes WHERE venue_id = v;
      DELETE FROM app.venue_payees WHERE venue_id = v;
      DELETE FROM app.branches WHERE venue_id = v;
      DELETE FROM app.venues WHERE id = v;
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
  END IF;
END $$;
