import bcrypt from "bcryptjs";

/**
 * One cost for every password hash in the app, the seed included. The dummy hash below is
 * compared when the email does not exist, and it only hides that fact if it takes as long
 * as a real compare.
 */
export const BCRYPT_COST = 10; // set this to the cost your seed uses today

export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_COST);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
export const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);