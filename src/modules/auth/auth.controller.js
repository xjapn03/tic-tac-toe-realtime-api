import { register, login } from './auth.service.js';
import { validateRegisterPayload, validateLoginPayload } from './auth.schemas.js';
import { HttpError } from '../../utils/http-error.js';
import { isAdminUsername } from '../../config/admin.js';

/**
 * Handles user registration request.
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 */
export const registerHandler = async (req, res, next) => {
  try {
    const validation = validateRegisterPayload(req.body);
    if (!validation.valid) {
      throw new HttpError(400, validation.error);
    }

    const { user, token } = await register(
      validation.value.username,
      validation.value.password
    );

    return res.status(201).json({ token, user });
  } catch (error) {
    return next(error);
  }
};

/**
 * Handles user login request.
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 */
export const loginHandler = async (req, res, next) => {
  try {
    const validation = validateLoginPayload(req.body);
    if (!validation.valid) {
      throw new HttpError(400, validation.error);
    }

    const { user, token } = await login(
      validation.value.username,
      validation.value.password
    );

    return res.status(200).json({ token, user });
  } catch (error) {
    return next(error);
  }
};

/**
 * Retrieves the currently authenticated user's profile.
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 */
export const getMeHandler = async (req, res, next) => {
  try {
    const { id, username } = req.user;

    return res.status(200).json({ user: { id, username, isAdmin: isAdminUsername(username) } });
  } catch (error) {
    return next(error);
  }
};
