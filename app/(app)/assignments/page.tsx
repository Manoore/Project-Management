import { redirect } from 'next/navigation';

// Who has what now lives on Teams & workload; old links still land there.
export default function AssignmentsPage() {
  redirect('/teams?view=tasks');
}
