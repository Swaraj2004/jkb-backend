import { Request, Response } from 'express';
import { prismaClient } from '../utils/database';
import { errorJson, successJson } from '../utils/common_funcs';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { ERROR_CODES, STATUS_CODES } from '../utils/consts';

export async function getRolesById(
  req: Request,
  res: Response,
  roleId: string
): Promise<void> {
  try {
    const role = await prismaClient.role.findUnique({ where: { id: roleId } });

    if (!role) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Role not found', ERROR_CODES.ROLE_NOT_FOUND));
      return;
    }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Role fetched successfully', role));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(errorJson('Failed to fetch role', ERROR_CODES.ROLE_FETCH_FAILED));
  }
}

export async function getAllRoles(req: Request, res: Response): Promise<void> {
  try {
    const roles = await prismaClient.role.findMany();
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Roles fetched successfully', roles));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(errorJson('Failed to fetch roles', ERROR_CODES.ROLE_FETCH_FAILED));
  }
}

export async function createRole(req: Request, res: Response): Promise<void> {
  try {
    const { name } = req.body;
    if (!name) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Role name is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    const newRole = await prismaClient.role.create({ data: { name: name } });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(successJson('Role created successfully', newRole.id));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      res
        .status(STATUS_CODES.CONFLICT)
        .json(
          errorJson(
            'Role with this name already exists',
            ERROR_CODES.ROLE_ALREADY_EXISTS
          )
        );
      return;
    }
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(errorJson('Failed to create role', ERROR_CODES.ROLE_CREATE_FAILED));
  }
}

export async function deleteRole(
  req: Request,
  res: Response,
  roleId: string
): Promise<void> {
  try {
    const role = await prismaClient.role.findUnique({ where: { id: roleId } });

    if (!role) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Role not found', ERROR_CODES.ROLE_NOT_FOUND));
      return;
    }

    if (role.name === 'super_admin') {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Super admin role cannot be deleted',
            ERROR_CODES.SUPER_ADMIN_PROTECTED
          )
        );
      return;
    }

    await prismaClient.role.delete({ where: { id: roleId } });

    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .send(successJson('Role Deleted Successfully!', 1));
  } catch (error) {
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(errorJson('Failed to delete role', ERROR_CODES.ROLE_DELETE_FAILED));
  }
}

export async function updateRole(req: Request, res: Response): Promise<void> {
  try {
    const { id, name } = req.body;
    if (!id || !name) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Role id and name are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    await prismaClient.role.update({
      where: { id },
      data: { name },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Role updated successfully', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Role not found', ERROR_CODES.ROLE_NOT_FOUND));
    } else if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      res
        .status(STATUS_CODES.CONFLICT)
        .json(
          errorJson(
            'Role with this name already exists',
            ERROR_CODES.ROLE_ALREADY_EXISTS
          )
        );
    } else {
      res
        .status(STATUS_CODES.UPDATE_FAILURE)
        .json(
          errorJson('Failed to update role', ERROR_CODES.ROLE_UPDATE_FAILED)
        );
    }
  }
}
