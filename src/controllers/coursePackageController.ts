import { Request, Response } from 'express';
import { errorJson, successJson } from '../utils/common_funcs';
import { prismaClient } from '../utils/database';
import { ERROR_CODES, PROFESSOR_ROLE, STATUS_CODES } from '../utils/consts';
import { PackageRequestBody } from '../models/package_req_body';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

// TODO: fix this as the total_fees and student_fees is not updated also sync in payments
export async function updateCoursePackage(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { id, ...rest } = req.body;
    const subjectReqBody: PackageRequestBody = rest;

    if (
      !id ||
      !subjectReqBody.package_name ||
      subjectReqBody.package_fees === undefined ||
      !Array.isArray(subjectReqBody.subjects)
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'id, package_name, package_fees, and subjects are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    const updatedPackage = await prismaClient.package.update({
      where: { id: id },
      data: {
        package_name: subjectReqBody.package_name,
        package_fees: subjectReqBody.package_fees,
      },
    });

    // OPTIMIZE: think of a way to optimize if possible
    await prismaClient.packageSubject.deleteMany({
      where: { package_id: updatedPackage.id },
    });

    const data = subjectReqBody.subjects.map((subject) => ({
      package_id: updatedPackage.id,
      subject_id: subject,
    }));

    await prismaClient.packageSubject.createMany({
      data: data,
    });

    res
      .status(STATUS_CODES.UPDATE_SUCCESS)
      .json(successJson('CoursePackage Updated Successfully!', 1));
  } catch (error: any) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson('Course package not found', ERROR_CODES.PACKAGE_NOT_FOUND)
        );
      return;
    }
    res
      .status(STATUS_CODES.UPDATE_FAILURE)
      .json(
        errorJson(
          'Failed to update course package',
          ERROR_CODES.PACKAGE_UPDATE_FAILED
        )
      );
  }
}

export async function deleteCoursePackage(
  req: Request,
  res: Response,
  course_package_id: string
): Promise<void> {
  try {
    await prismaClient.package.delete({
      where: { id: course_package_id },
    });
    res
      .status(STATUS_CODES.DELETE_SUCCESS)
      .send(successJson('CoursePackage deleted Successfully!', 1));
  } catch (error: any) {
    if (
      error instanceof PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson('Course package not found', ERROR_CODES.PACKAGE_NOT_FOUND)
        );
      return;
    }
    res
      .status(STATUS_CODES.DELETE_FAILURE)
      .json(
        errorJson(
          'Failed to delete course package',
          ERROR_CODES.PACKAGE_DELETE_FAILED
        )
      );
  }
}

export async function createCoursePackage(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const createRecord: PackageRequestBody = req.body;
    if (
      !createRecord?.package_name ||
      createRecord.package_fees === undefined ||
      !Array.isArray(createRecord.subjects)
    ) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'package_name, package_fees, and subjects are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    const newPackage = await prismaClient.package.create({
      data: {
        package_name: createRecord.package_name,
        package_fees: createRecord.package_fees,
      },
    });

    if (!newPackage) {
      res
        .status(STATUS_CODES.CREATE_FAILURE)
        .json(
          errorJson(
            'Failed to create course package',
            ERROR_CODES.PACKAGE_CREATE_FAILED
          )
        );
      return;
    }

    const data = createRecord.subjects.map((subject) => ({
      package_id: newPackage.id,
      subject_id: subject,
    }));

    await prismaClient.packageSubject.createMany({
      data: data,
    });

    res
      .status(STATUS_CODES.CREATE_SUCCESS)
      .json(successJson('CoursePackage created successfully!', newPackage.id));
  } catch (error: any) {
    res
      .status(STATUS_CODES.CREATE_FAILURE)
      .json(
        errorJson(
          'Failed to create course package',
          ERROR_CODES.PACKAGE_CREATE_FAILED
        )
      );
  }
}

export async function getStudentPackages(
  req: Request,
  res: Response,
  student_id: string
): Promise<void> {
  try {
    // const { student_id } = req.params;
    const student = await prismaClient.studentDetail.findUnique({
      where: { user_id: student_id },
      include: {
        studentPackages: {
          include: {
            package: true,
          },
        },
      },
    });

    if (!student) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Student not found!', ERROR_CODES.STUDENT_NOT_FOUND));
      return;
    }

    // Filter out any nulls (if a package wasn't found).
    const validPackages = student.studentPackages
      .map((studentPackage) => studentPackage.package)
      .filter((pkg) => pkg !== null);

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Record fetched successfully', validPackages));
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch student packages',
          ERROR_CODES.PACKAGE_FETCH_FAILED
        )
      );
  }
}

export async function getSubjectPackageUsers(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { subject_package_id, year } = req.query;
    if (!subject_package_id) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'subject_package_id is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    // Build filter for StudentDetail.
    // let filter: any = {
    //   studentPackages: {
    //     some: {
    //       package_id: subject_package_id as string
    //
    //     } // Assuming 'packages' is a string[] field.
    //   },
    // };
    //
    // if (year) {
    //   const y = parseInt(year as string);
    //   if (isNaN(y)) {
    //     res.status(STATUS_CODES.BAD_REQUEST).json(errorJson('Invalid year', null));
    //     return;
    //   }
    //   // Filter by createdAt between the start and end of the year. (1st april to next year 31 march)
    //   const startDate = new Date(y, 3, 15);
    //   const endDate = new Date(y + 1, 3, 14, 23, 59, 59, 999);
    //   filter.created_at = {
    //     gte: startDate,
    //     lte: endDate,
    //   };
    // }

    const numericYear = year ? parseInt(year as string) : undefined;

    if (year && isNaN(numericYear!)) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson('year must be a valid number', ERROR_CODES.INVALID_YEAR)
        );
      return;
    }

    // console.log(filter);
    const users = await prismaClient.user.findMany({
      where: {
        studentDetail: {
          studentPackages: {
            some: {
              package_id: subject_package_id as string,
              year: numericYear,
            },
          },
        },
      },
      select: {
        email: true,
        full_name: true,
        phone: true,
        location: true,
        id: true,
        lastlogin: true,
        created_at: true,
        studentDetail: {
          include: {
            branch: true,
            fees: {
              orderBy: { year: 'desc' },
              take: 1,
            },
            studentPackages: {
              select: { package: true },
            },
            studentSubjects: {
              select: { subject: true },
            },
          },
        },
        userRole: {
          select: { role: { select: { id: true, name: true } } },
        },
      },
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Record fetched successfully', users));
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch users for this course package',
          ERROR_CODES.PACKAGE_FETCH_FAILED
        )
      );
  }
}

export async function getAllCoursePackages(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const coursePackages = await prismaClient.package.findMany({
      include: {
        packageSubjects: {
          select: {
            subject: true,
          },
        },
      },
    });
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(
        successJson('Course Packages Fetched Successfully!', coursePackages)
      );
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch course packages',
          ERROR_CODES.PACKAGE_FETCH_FAILED
        )
      );
  }
}
export async function getAllCoursePackagesIdName(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const coursePackages = await prismaClient.package.findMany({
      select: { id: true, package_name: true },
    });
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(
        successJson('Course Packages Fetched Successfully!', coursePackages)
      );
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch course packages',
          ERROR_CODES.PACKAGE_FETCH_FAILED
        )
      );
  }
}

export async function getCoursePackageById(
  req: Request,
  res: Response,
  course_package_id: string
): Promise<void> {
  try {
    const coursePackage = await prismaClient.package.findUnique({
      where: { id: course_package_id },
    });

    if (!coursePackage) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson('Course package not found', ERROR_CODES.PACKAGE_NOT_FOUND)
        );
      return;
    }
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Course Package Fetched Successfully!', coursePackage));
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch course package',
          ERROR_CODES.PACKAGE_FETCH_FAILED
        )
      );
  }
}

export async function getProfessors(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const professors = await prismaClient.user.findMany({
      where: {
        userRole: {
          some: {
            role: {
              name: PROFESSOR_ROLE,
            },
          },
        },
      },
      select: {
        email: true,
        full_name: true,
        phone: true,
        location: true,
        id: true,
        lastlogin: true,
        created_at: true,
      },
    });

    if (!professors) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson('Professors not found', ERROR_CODES.PROFESSOR_NOT_FOUND)
        );
      return;
    }
    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Professors Fetched Successfully!', professors));
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch professors',
          ERROR_CODES.PROFESSOR_FETCH_FAILED
        )
      );
  }
}

export async function getBatches(req: Request, res: Response): Promise<void> {
  try {
    const batches = await prismaClient.batch.findMany();

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Batches Fetched Successfully!', batches));
  } catch (error: any) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson('Failed to fetch batches', ERROR_CODES.BATCH_FETCH_FAILED)
      );
  }
}

export async function getBatchDetails(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const batch_id = req.params.batch_id;

    const [batches, lectures] = await Promise.all([
      prismaClient.batch.findUnique({
        where: { id: batch_id },

        select: {
          name: true,
          id: true,

          batchProfessors: {
            select: {
              professor: {
                select: {
                  id: true,
                  full_name: true,
                },
              },
            },
          },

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

                  attendance: {
                    where: {
                      lecture: {
                        batch_id: batch_id,
                      },
                    },

                    select: {
                      count: true,

                      lecture: {
                        select: {
                          id: true,
                          remark: true,
                          total_count: true,
                        },
                      },
                    },
                  },
                },
              },

              batch: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      }),

      prismaClient.lecture.findMany({
        where: {
          batch_id: batch_id,
        },

        select: {
          id: true,
          remark: true,
          total_count: true,
        },
      }),
    ]);

    if (!batches) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('Batch not found', ERROR_CODES.BATCH_NOT_FOUND));
      return;
    }

    batches.studentBatches.forEach((studentBatch) => {
      const existingLectureIds = new Set(
        studentBatch.student.attendance.map((a) => a.lecture.id)
      );

      lectures.forEach((lecture) => {
        if (!existingLectureIds.has(lecture.id)) {
          studentBatch.student.attendance.push({
            count: 0,

            lecture: {
              id: lecture.id,
              remark: lecture.remark,
              total_count: lecture.total_count,
            },
          });
        }
      });
    });

    res
      .status(STATUS_CODES.SELECT_SUCCESS)
      .json(successJson('Batches Fetched Successfully!', batches));
  } catch (error: any) {
    console.log(error);

    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to fetch batch details',
          ERROR_CODES.BATCH_FETCH_FAILED
        )
      );
  }
}
