export type UserProfile = {
  username: string;
  email: string;
  role: 'viewer' | 'qa' | 'admin';
};

export class UserFactory {
  static create(overrides?: Partial<UserProfile>): UserProfile {
    const seed = Date.now();
    return {
      username: `qa-user-${seed}`,
      email: `qa-user-${seed}@example.test`,
      role: 'qa',
      ...overrides,
    };
  }
}
