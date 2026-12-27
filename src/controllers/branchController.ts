import express, { Request, Response } from 'express';
import { errorJson, successJson } from '../utils/common_funcs';
import { prismaClient } from '../utils/database';
import { ERROR_CODES, STATUS_CODES } from '../utils/consts';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

export async function editBranch(req: Request, res: Response): Promise<void> {
  try {
    const branchId = req.params.branch_id;

    const { name } = req.body;
    if (!name) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Branch name is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const updatedBranch = await prismaClient.branch.update({
      where: { id: branchId },
      data: { name: name },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Branch Updated Successfully', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Branch not found', ERROR_CODES.BRANCH_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson('Failed to update branch', ERROR_CODES.BRANCH_UPDATE_FAILED)
      );
  }
}

export async function deleteBranch(req: Request, res: Response): Promise<void> {
  try {
    const branchId = req.params.branch_id;

    const branch = await prismaClient.branch.delete({
      where: { id: branchId },
    });

    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .send(successJson('Branch Deleted Succesfully!', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Branch not found', ERROR_CODES.BRANCH_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(
        errorJson('Failed to delete branch', ERROR_CODES.BRANCH_DELETE_FAILED)
      );
  }
}

export async function getBranchById(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const branchId = req.params.branch_id;

    const branch = await prismaClient.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true },
    });

    if (!branch) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Branch not found', ERROR_CODES.BRANCH_NOT_FOUND));
      return;
    }

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Get branch SuccessFull!', branch));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson('Failed to fetch branch', ERROR_CODES.BRANCH_FETCH_FAILED)
      );
  }
}

export async function getAllBranchesIdName(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const branches = await prismaClient.branch.findMany({
      select: { id: true, name: true },
    });
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Get Branches SuccessFul', branches));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson('Failed to fetch branches', ERROR_CODES.BRANCH_FETCH_FAILED)
      );
  }
}

export async function createBranch(req: Request, res: Response): Promise<void> {
  try {
    const { name } = req.body;

    if (!name) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Branch name is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const newBranch = await prismaClient.branch.create({
      data: { name: name },
    });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(successJson('Branch Created successfully!', newBranch.id));
  } catch (error) {
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(
        errorJson('Failed to create branch', ERROR_CODES.BRANCH_CREATE_FAILED)
      );
  }
}
