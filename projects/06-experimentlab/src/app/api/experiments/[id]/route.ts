import { NextResponse } from 'next/server';
import { SEEDED_EXPERIMENTS, getExperimentResults } from '@/lib/experiments';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const experiment = SEEDED_EXPERIMENTS.find(e => e.id === id);
  if (!experiment) {
    return NextResponse.json({ error: 'Experiment not found' }, { status: 404 });
  }
  const results = getExperimentResults(experiment);
  return NextResponse.json({ experiment, results });
}
