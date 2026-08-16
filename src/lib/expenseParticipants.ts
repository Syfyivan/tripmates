function uniqueNames(names: readonly string[]) {
  return Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)));
}

export function normalizeParticipants(
  participants: readonly string[] | null | undefined,
  members: readonly string[],
) {
  const selected = uniqueNames(participants ?? []);
  return selected.length > 0 ? selected : uniqueNames(members);
}

export function formatParticipantSummary(
  participants: readonly string[] | null | undefined,
  members: readonly string[],
) {
  const selected = normalizeParticipants(participants, members);
  const allMembers = uniqueNames(members);
  const selectedSet = new Set(selected);

  if (
    selected.length === allMembers.length &&
    allMembers.every((member) => selectedSet.has(member))
  ) {
    return '全员';
  }

  return selected.join('+') || '全员';
}
