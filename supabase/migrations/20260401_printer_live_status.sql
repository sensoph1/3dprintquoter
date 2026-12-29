-- Printer Live Status: Real-time telemetry pushed by the optional local Bambu LAN bridge

CREATE TABLE IF NOT EXISTS printer_live_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  printer_key TEXT NOT NULL,
  serial TEXT DEFAULT '',
  printer_name TEXT DEFAULT '',
  online BOOLEAN NOT NULL DEFAULT false,
  gcode_state TEXT NOT NULL DEFAULT 'IDLE',
  progress_pct INTEGER NOT NULL DEFAULT 0,
  remaining_minutes INTEGER NOT NULL DEFAULT 0,
  current_file TEXT DEFAULT '',
  subtask_name TEXT DEFAULT '',
  nozzle_temp NUMERIC(5, 1),
  bed_temp NUMERIC(5, 1),
  layer_num INTEGER,
  total_layer_num INTEGER,
  ams_trays JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, printer_key)
);

ALTER TABLE printer_live_status ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can view own printer status' AND tablename = 'printer_live_status') THEN
    CREATE POLICY "Users can view own printer status" ON printer_live_status
      FOR SELECT USING (auth.uid() = user_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can insert own printer status' AND tablename = 'printer_live_status') THEN
    CREATE POLICY "Users can insert own printer status" ON printer_live_status
      FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can update own printer status' AND tablename = 'printer_live_status') THEN
    CREATE POLICY "Users can update own printer status" ON printer_live_status
      FOR UPDATE USING (auth.uid() = user_id);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can delete own printer status' AND tablename = 'printer_live_status') THEN
    CREATE POLICY "Users can delete own printer status" ON printer_live_status
      FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_printer_live_status_user_id ON printer_live_status(user_id);

-- Enable Supabase Realtime on printer_live_status (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'printer_live_status'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE printer_live_status;
  END IF;
END $$;
