import { Request, Response } from 'express';
import { prismaClient } from '../utils/database';
import { errorJson, successJson } from '../utils/common_funcs';
import {
  ADMIN_ROLE,
  ERROR_CODES,
  PROFESSOR_ROLE,
  STUDENT_ROLE,
  SUPER_ADMIN_ROLE,
  STATUS_CODES,
  ATTENDANCE_WAIT_TIME,
} from '../utils/consts';
import { AuthenticatedRequest } from '../middlewares/authMiddleware';

async function resolveStudentDetailId(
  req: AuthenticatedRequest,
  studentIdFromClient?: string
): Promise<string | null> {
  const role = req.user?.role_name;
  if (role === STUDENT_ROLE) {
    // Contract: student_id = StudentDetail.id, but JWT has user_id.
    const studentDetail = await prismaClient.studentDetail.findUnique({
      where: { user_id: req.user!.user_id },
      select: { id: true },
    });
    return studentDetail?.id ?? null;
  }

  // ADMIN/SUPER_ADMIN/PROFESSOR can look up by client-provided StudentDetail.id
  if (
    role === ADMIN_ROLE ||
    role === SUPER_ADMIN_ROLE ||
    role === PROFESSOR_ROLE
  ) {
    return studentIdFromClient ?? null;
  }

  return null;
}

async function isStudentEnrolledInBatch(
  studentDetailId: string,
  batchId: string
): Promise<boolean> {
  const enrollment = await prismaClient.studentBatch.findFirst({
    where: { student_id: studentDetailId, batch_id: batchId },
    select: { student_id: true },
  });
  return !!enrollment;
}

async function isProfessorAssignedToBatch(
  professorId: string,
  batchId: string
): Promise<boolean> {
  const access = await prismaClient.batchProfessor.findFirst({
    where: { professor_id: professorId, batch_id: batchId },
    select: { professor_id: true },
  });
  return !!access;
}

export async function getLectureAttendance(
  req: AuthenticatedRequest,
  res: Response,
  lectureId: string
): Promise<void> {
  try {
    if (!lectureId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'lecture_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const lecture = await prismaClient.lecture.findUnique({
      where: { id: lectureId },
      select: {
        id: true,
        professor_id: true,
        batch_id: true,
        total_count: true,
      },
    });

    if (!lecture) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Lecture not found', ERROR_CODES.LECTURE_NOT_FOUND));
      return;
    }

    if (req.user?.role_name === PROFESSOR_ROLE) {
      if (lecture.professor_id !== req.user.user_id) {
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

    // Get all students in batch
    const students = await prismaClient.batch.findUnique({
      where: { id: lecture.batch_id },
      select: {
        studentBatches: {
          select: {
            student: {
              select: {
                id: true,
                user: {
                  select: {
                    full_name: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // Get attendance records (count)
    const attendanceRecords = await prismaClient.attendance.findMany({
      where: { lecture_id: lectureId },
      select: {
        student_id: true,
        count: true,
      },
    });

    // Map student_id -> count
    const attendanceMap = new Map(
      attendanceRecords.map((a) => [a.student_id, a.count])
    );

    const batchStudents = students?.studentBatches ?? [];

    const studentAttendance = batchStudents.map(({ student }) => {
      const count = attendanceMap.get(student.id) || 0;
      const total = lecture.total_count || 0;

      return {
        student_id: student.id,
        student_name: student.user?.full_name || 'Unknown',
        attended_count: count,
        total_count: total,
        percentage: total > 0 ? (count / total) * 100 : 0,
      };
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Records fetched successfully', studentAttendance));
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch lecture attendance',
          ERROR_CODES.ATTENDANCE_FETCH_FAILED
        )
      );
  }
}

export async function getStudentBatches(
  req: AuthenticatedRequest,
  res: Response,
  studentId: string
) {
  try {
    const role = req.user?.role_name;
    const resolvedStudentDetailId =
      role === STUDENT_ROLE
        ? await resolveStudentDetailId(req, undefined)
        : await resolveStudentDetailId(req, studentId);

    if (!resolvedStudentDetailId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Valid student_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const studentBatches = await prismaClient.studentDetail.findUnique({
      where: { id: resolvedStudentDetailId },
      select: {
        studentBatches: {
          select: {
            batch: {
              select: { id: true, name: true },
            },
          },
        },
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(
        successJson('Attendance records retrieved successfully', studentBatches)
      );
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch student batches',
          ERROR_CODES.BATCH_FETCH_FAILED
        )
      );
  }
}

export async function getStudentBatchAttendance(
  req: AuthenticatedRequest,
  res: Response,
  studentId: string,
  batchId: string
) {
  try {
    if (!batchId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'batch_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const resolvedStudentDetailId =
      (await resolveStudentDetailId(req, studentId)) ?? null;

    if (!resolvedStudentDetailId) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson('Student record not found', ERROR_CODES.STUDENT_NOT_FOUND)
        );
      return;
    }

    const batch = await prismaClient.batch.findUnique({
      where: { id: batchId },
      select: {
        name: true,
        lectures: {
          orderBy: { created_at: 'desc' },
          include: {
            attendance: {
              where: { student_id: resolvedStudentDetailId },
              select: { count: true },
            },
            professor: {
              select: { full_name: true },
            },
          },
        },
      },
    });

    if (!batch) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Batch not found', ERROR_CODES.BATCH_NOT_FOUND));
      return;
    }

    // Student access check
    if (req.user?.role_name === STUDENT_ROLE) {
      const enrolled = await isStudentEnrolledInBatch(
        resolvedStudentDetailId,
        batchId
      );
      if (!enrolled) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: not enrolled in this batch',
              ERROR_CODES.BATCH_NOT_ENROLLED
            )
          );
        return;
      }
    }

    // Professor access check
    if (req.user?.role_name === PROFESSOR_ROLE) {
      const ok = await isProfessorAssignedToBatch(req.user.user_id, batchId);
      if (!ok) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: not assigned to this batch',
              ERROR_CODES.BATCH_NOT_ASSIGNED
            )
          );
        return;
      }
    }

    const lecturesAttendance = batch.lectures.map((lecture) => {
      const count = lecture.attendance[0]?.count || 0;
      const total = lecture.total_count || 0;

      return {
        lecture_id: lecture.id,
        lecture_mode: lecture.lecture_mode,
        professor_name: lecture.professor.full_name,
        attendance_toggle: lecture.attendance_toggle,
        attended_count: count,
        total_count: total,
        percentage: total > 0 ? (count / total) * 100 : 0,
        created_at: lecture.created_at,
      };
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(
        successJson(
          'Attendance records retrieved successfully',
          lecturesAttendance
        )
      );
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch student batch attendance',
          ERROR_CODES.ATTENDANCE_FETCH_FAILED
        )
      );
  }
}

export async function markAttendance(
  req: AuthenticatedRequest,
  res: Response,
  lectureId: string,
  studentId: string
) {
  try {
    if (!lectureId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'lecture_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const lecture = await prismaClient.lecture.findUnique({
      where: { id: lectureId },
      select: {
        id: true,
        attendance_toggle: true,
        professor_id: true,
        total_count: true,
        batch_id: true,
      },
    });

    if (!lecture) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Lecture not found', ERROR_CODES.LECTURE_NOT_FOUND));
      return;
    }

    if (!lecture.attendance_toggle) {
      res
        .status(STATUS_CODES.FORBIDDEN_REQUEST)
        .json(
          errorJson(
            'Attendance is closed for this lecture',
            ERROR_CODES.ATTENDANCE_CLOSED
          )
        );
      return;
    }

    const resolvedStudentDetailId = await resolveStudentDetailId(
      req,
      studentId
    );

    if (!resolvedStudentDetailId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(errorJson('Invalid student_id', ERROR_CODES.INVALID_INPUT));
      return;
    }

    // Professors can mark only for their lecture
    if (req.user?.role_name === PROFESSOR_ROLE) {
      if (lecture.professor_id !== req.user.user_id) {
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

    // Check student enrollment in batch
    const enrolled = await isStudentEnrolledInBatch(
      resolvedStudentDetailId,
      lecture.batch_id
    );

    if (!enrolled) {
      res
        .status(STATUS_CODES.FORBIDDEN_REQUEST)
        .json(
          errorJson(
            'Forbidden: not enrolled in this lecture batch',
            ERROR_CODES.BATCH_NOT_ENROLLED
          )
        );
      return;
    }

    const existing = await prismaClient.attendance.findUnique({
      where: {
        lecture_id_student_id: {
          lecture_id: lectureId,
          student_id: resolvedStudentDetailId,
        },
      },
      select: { count: true, updated_at: true },
    });

    let attendance;

    if (existing) {
      if (existing.count >= lecture.total_count) {
        res
          .status(STATUS_CODES.CREATE_SUCCESS)
          .json(successJson('Already marked for this session', lectureId));
        return;
      }
      const now = new Date();
      const lastUpdated = new Date(existing.updated_at);
      const diffInMs = now.getTime() - lastUpdated.getTime();
      const diffInMins = diffInMs / (1000 * 60);
      // console.log(diffInMins);
      if (diffInMins < ATTENDANCE_WAIT_TIME) {
        res
          .status(STATUS_CODES.TOO_MANY_REQUESTS)
          .json(
            errorJson(
              `Please wait ${ATTENDANCE_WAIT_TIME} minutes before marking attendance again`,
              ERROR_CODES.ATTENDANCE_RATE_LIMITED
            )
          );
        return;
      }

      attendance = await prismaClient.attendance.update({
        where: {
          lecture_id_student_id: {
            lecture_id: lectureId,
            student_id: resolvedStudentDetailId,
          },
        },
        data: {
          count: {
            increment: 1,
          },
        },
      });
    } else {
      // First ever attendance
      attendance = await prismaClient.attendance.create({
        data: {
          lecture_id: lectureId,
          student_id: resolvedStudentDetailId,
          count: 1,
        },
      });
    }

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(
        successJson('Attendance Marked Successfully', attendance.lecture_id)
      );
  } catch (error) {
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(
        errorJson(
          'Failed to mark attendance',
          ERROR_CODES.ATTENDANCE_MARK_FAILED
        )
      );
  }
}

export async function toggleLectureAttendance(
  req: AuthenticatedRequest,
  res: Response,
  lectureId: string
): Promise<void> {
  try {
    if (!lectureId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'lecture_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    let { attendance_toggle } = req.body as { attendance_toggle?: any };

    // Convert string to boolean
    if (attendance_toggle === 'true') attendance_toggle = true;
    if (attendance_toggle === 'false') attendance_toggle = false;

    if (typeof attendance_toggle !== 'boolean') {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'attendance_toggle must be a boolean',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    const lecture = await prismaClient.lecture.findUnique({
      where: { id: lectureId },
      select: { id: true, professor_id: true },
    });

    if (!lecture) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Lecture not found', ERROR_CODES.LECTURE_NOT_FOUND));
      return;
    }

    if (req.user?.role_name === PROFESSOR_ROLE) {
      if (lecture.professor_id !== req.user.user_id) {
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
      where: { id: lectureId },
      data: {
        attendance_toggle,
        ...(attendance_toggle === true && {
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
      .json(successJson('Lecture attendance toggled successfully', updated.id));
  } catch (error) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to toggle lecture attendance',
          ERROR_CODES.ATTENDANCE_TOGGLE_FAILED
        )
      );
  }
}

export async function toggleBatchAttendance(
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
            'batch_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const { attendance_toggle } = req.body as { attendance_toggle?: unknown };
    if (typeof attendance_toggle !== 'boolean') {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'attendance_toggle must be a boolean',
            ERROR_CODES.INVALID_INPUT
          )
        );
      return;
    }

    if (req.user?.role_name === PROFESSOR_ROLE) {
      const ok = await isProfessorAssignedToBatch(req.user.user_id, batchId);
      if (!ok) {
        res
          .status(STATUS_CODES.FORBIDDEN_REQUEST)
          .json(
            errorJson(
              'Forbidden: not assigned to this batch',
              ERROR_CODES.BATCH_NOT_ASSIGNED
            )
          );
        return;
      }
    }

    const batchExists = await prismaClient.batch.findUnique({
      where: { id: batchId },
      select: { id: true },
    });

    if (!batchExists) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Batch not found', ERROR_CODES.BATCH_NOT_FOUND));
      return;
    }

    const result = await prismaClient.lecture.updateMany({
      where: { batch_id: batchId },
      data: { attendance_toggle },
    });

    res.status(STATUS_CODES.UPDATE_SUCCESS).json(
      successJson('Batch attendance toggled successfully', {
        batch_id: batchId,
        updated_lectures: result.count,
        attendance_toggle,
      })
    );
  } catch (error) {
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to toggle batch attendance',
          ERROR_CODES.ATTENDANCE_TOGGLE_FAILED
        )
      );
  }
}
