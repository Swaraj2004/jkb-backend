import { Request, Response } from 'express';
import { prismaClient } from '../utils/database';
import { errorJson, successJson } from '../utils/common_funcs';
import { ERROR_CODES, PROFESSOR_ROLE, STATUS_CODES } from '../utils/consts';
import { LectureCreateDTO } from '../models/professor_req_body';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

/**
 * GET /professor/subjects?professor_id=...
 * Retrieves all subjects associated with a given professor.
 */
export async function getProfessorSubjects(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const professorId = req.query.professor_id as string;
    if (!professorId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'professor_id query parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const subjects = await prismaClient.subject.findMany({
      where: {
        subjectProfessors: {
          some: { professor_id: professorId },
        },
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Subjects fetched successfully', subjects));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch professor subjects',
          ERROR_CODES.SUBJECT_FETCH_FAILED
        )
      );
  }
}

/**
 * GET /professor/lectures?professor_id=...
 * Retrieves all lectures for a professor including the associated subject info.
 */
export async function getProfessorLectures(
  req: Request,
  res: Response,
  professorId: string
): Promise<void> {
  try {
    if (!professorId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'professor_id query parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const lectures = await prismaClient.lecture.findMany({
      where: { professor_id: professorId },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Lectures fetched successfully', lectures));
  } catch (error) {
    // console.error('Error fetching lectures:', error);
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch professor lectures',
          ERROR_CODES.LECTURE_FETCH_FAILED
        )
      );
  }
}

// get lectures for the given batch_id
export async function getBatchLectures(
  req: AuthenticatedRequest,
  res: Response,
  batchId: string
): Promise<void> {
  try {
    if (!batchId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'batch_id query parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    if (req.user?.role_name === PROFESSOR_ROLE) {
      const assignment = await prismaClient.batchProfessor.findFirst({
        where: {
          batch_id: batchId,
          professor_id: req.user.user_id,
        },
        select: { batch_id: true },
      });
      if (!assignment) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: professor is not assigned to this batch',
              ERROR_CODES.BATCH_NOT_ASSIGNED
            )
          );
        return;
      }
    }

    const batchLectures = await prismaClient.batch.findMany({
      where: { id: batchId },
      select: {
        id: true,
        lectures: {
          select: {
            id: true,
            lecture_mode: true,
            attendance_toggle: true,
            professor: {
              select: { full_name: true },
            },
          },
        },
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Batch Lectures fetched successfully', batchLectures));
  } catch (error) {
    // console.error('Error fetching lectures:', error);
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch batch lectures',
          ERROR_CODES.LECTURE_FETCH_FAILED
        )
      );
  }
}

/**
 * POST /professor/lectures
 * Creates a new lecture record.
 */
export async function createProfessorLectures(
  req: Request<{}, {}, LectureCreateDTO>,
  res: Response
): Promise<void> {
  try {
    const lectureData = req.body;

    if (
      // !lectureData.subject_id ||
      !lectureData.professor_id ||
      !lectureData.batch_id ||
      !lectureData.lecture_mode
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Missing required fields: professor_id, batch_id, lecture_mode',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    // If the caller is a professor, ensure they are assigned to the batch and
    // that they are creating a lecture for themselves (not someone else).
    const role = (req as AuthenticatedRequest).user?.role_name;
    const callerUserId = (req as AuthenticatedRequest).user?.user_id;

    if (role === PROFESSOR_ROLE) {
      if (!callerUserId || lectureData.professor_id !== callerUserId) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: cannot create lecture for others',
              ERROR_CODES.LECTURE_OWNERSHIP_DENIED
            )
          );
        return;
      }

      const access = await prismaClient.batchProfessor.findFirst({
        where: {
          batch_id: lectureData.batch_id,
          professor_id: lectureData.professor_id,
        },
        select: { professor_id: true },
      });

      if (!access) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: professor is not assigned to this batch',
              ERROR_CODES.BATCH_NOT_ASSIGNED
            )
          );
        return;
      }
    }

    const createPayload = {
      professor_id: lectureData.professor_id,
      batch_id: lectureData.batch_id,
      lecture_mode: lectureData.lecture_mode,
      remark: lectureData.remark ?? null,
      attendance_toggle:
        typeof lectureData.attendance_toggle === 'boolean'
          ? lectureData.attendance_toggle
          : true,
      total_count:
        lectureData.attendance_toggle === true ||
        lectureData.attendance_toggle === 'true'
          ? 1
          : 0,
    };
    const newLecture = await prismaClient.lecture.create({
      data: createPayload,
    });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(successJson('Lecture created successfully', newLecture.id));
  } catch (error) {
    console.log(error);
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(
        errorJson('Failed to create lecture', ERROR_CODES.LECTURE_CREATE_FAILED)
      );
  }
}

/**
 * PUT /professor/lectures
 * Updates an existing lecture (e.g. updating the attendance toggle).
 */
export async function updateProfessorLectures(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const updatedLecture = req.body;

    if (!updatedLecture.id) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Lecture ID (id) is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const rawValue = updatedLecture.attendance_toggle;

    const attendanceToggle =
      rawValue === true || rawValue === 'true'
        ? true
        : rawValue === false || rawValue === 'false'
          ? false
          : null;

    if (attendanceToggle === null) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'attendance_toggle must be true or false',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    const lecture = await prismaClient.lecture.findUnique({
      where: { id: updatedLecture.id },
      select: { id: true, professor_id: true },
    });

    if (!lecture) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Lecture not found', ERROR_CODES.LECTURE_NOT_FOUND));
      return;
    }

    const role = (req as AuthenticatedRequest).user?.role_name;
    const callerUserId = (req as AuthenticatedRequest).user?.user_id;

    // Professors can only toggle their lectures
    if (role === PROFESSOR_ROLE) {
      if (!callerUserId || lecture.professor_id !== callerUserId) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: lecture does not belong to you',
              ERROR_CODES.LECTURE_OWNERSHIP_DENIED
            )
          );
        return;
      }
    }

    const updated = await prismaClient.lecture.update({
      where: { id: updatedLecture.id },
      data: {
        attendance_toggle: attendanceToggle,
        ...(attendanceToggle === true && {
          total_count: {
            increment: 1,
          },
        }),
      },
      select: {
        id: true,
        attendance_toggle: true,
        total_count: true,
      },
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('Lecture updated successfully', updated.id));
  } catch (error) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson('Failed to update lecture', ERROR_CODES.LECTURE_UPDATE_FAILED)
      );
  }
}

/**
 * DELETE /professor/lectures/:lecture_id
 * Deletes a lecture by its ID.
 */
export async function deleteProfessorLectures(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const lectureId = req.params.lecture_id;
    if (!lectureId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'lecture_id path parameter is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    await prismaClient.lecture.delete({ where: { id: lectureId } });

    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .json(successJson('Lecture deleted successfully', 1));
  } catch (error) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Lecture not found', ERROR_CODES.LECTURE_NOT_FOUND));
      return;
    }
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(
        errorJson('Failed to delete lecture', ERROR_CODES.LECTURE_DELETE_FAILED)
      );
  }
}
