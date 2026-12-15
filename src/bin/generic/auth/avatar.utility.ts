import { Types } from 'mongoose';

interface AvatarUserSource {
  findMany(where: any, attributes?: string): Promise<any[]>;
}

interface AvatarEmployeeSource {
  findMany(where: any, attributes?: string): Promise<any[]>;
}

/**
 * The avatar of each admin user id: their own picture, else the picture of the
 * employee record that shares their email (the same rule /auth/me uses).
 * Ids that match no user, or have no picture anywhere, are absent from the map.
 */
export async function avatarsByUserId(
  users: AvatarUserSource,
  employees: AvatarEmployeeSource,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string | null>> {
  const ids = [
    ...new Set(
      userIds.filter((id): id is string => !!id && Types.ObjectId.isValid(id)),
    ),
  ];
  const result = new Map<string, string | null>();
  if (ids.length === 0) return result;

  const found = await users.findMany({ _id: { $in: ids } }, 'email avatarUrl');
  const missing = found.filter((user) => !user.avatarUrl && user.email);
  const fallback = new Map<string, string | null>();
  if (missing.length > 0) {
    const records = await employees.findMany(
      { email: { $in: missing.map((user) => user.email) } },
      'email avatarUrl',
    );
    for (const record of records) {
      if (record.avatarUrl && !fallback.has(record.email)) {
        fallback.set(record.email, record.avatarUrl);
      }
    }
  }
  for (const user of found) {
    result.set(
      String(user._id),
      user.avatarUrl ?? fallback.get(user.email) ?? null,
    );
  }
  return result;
}

/** The full name of each admin user id, for activities that stored an email instead. */
export async function namesByUserId(
  users: AvatarUserSource,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const ids = [
    ...new Set(
      userIds.filter((id): id is string => !!id && Types.ObjectId.isValid(id)),
    ),
  ];
  const result = new Map<string, string>();
  if (ids.length === 0) return result;
  const found = await users.findMany(
    { _id: { $in: ids } },
    'firstName lastName',
  );
  for (const user of found) {
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
    if (name) result.set(String(user._id), name);
  }
  return result;
}
