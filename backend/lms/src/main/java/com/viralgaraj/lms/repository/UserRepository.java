package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.Department;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import com.viralgaraj.lms.domain.enums.UserStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID>,
        org.springframework.data.jpa.repository.JpaSpecificationExecutor<User> {

    /** Paged admin list; company and department come in the same query (no per-row lookups). */
    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"company", "department"})
    org.springframework.data.domain.Page<User> findAll(org.springframework.data.jpa.domain.Specification<User> spec,
                                                       org.springframework.data.domain.Pageable pageable);

    /** Filtered list with company and department in the same query, for sorts the database can't do. */
    @Override
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = {"company", "department"})
    List<User> findAll(org.springframework.data.jpa.domain.Specification<User> spec,
                       org.springframework.data.domain.Sort sort);

    /** Rows of (status, awaitingApproval, count) for one company's employees: the HR Employees tab badges. */
    @Query("""
            select u.status, u.awaitingApproval, count(u) from User u
            where u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE and u.company.id = :companyId
            group by u.status, u.awaitingApproval
            """)
    List<Object[]> countEmployeesByStatusAndApproval(@Param("companyId") UUID companyId);

    /** Rows of (status, awaitingApproval, count) for every company's employees. */
    @Query("""
            select u.status, u.awaitingApproval, count(u) from User u
            where u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
            group by u.status, u.awaitingApproval
            """)
    List<Object[]> countEmployeesByStatusAndApproval();

    /** Departments that have at least one roster employee in the company (access requests aside), A–Z. */
    @Query("""
            select distinct d.name from User u join u.department d
            where u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE and u.awaitingApproval = false
              and u.company.id = :companyId
            order by d.name
            """)
    List<String> employeeDepartmentNames(@Param("companyId") UUID companyId);

    /** Departments that have at least one roster employee in any company, A–Z. */
    @Query("""
            select distinct d.name from User u join u.department d
            where u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE and u.awaitingApproval = false
            order by d.name
            """)
    List<String> employeeDepartmentNames();

    /** Rows of (role, status, awaitingApproval, count) for the admin Users tab badges. */
    @org.springframework.data.jpa.repository.Query(
            "select u.role, u.status, u.awaitingApproval, count(u) from User u group by u.role, u.status, u.awaitingApproval")
    List<Object[]> countByRoleStatusAndApproval();


    Optional<User> findByEmailIgnoreCase(String email);

    /** Whether any account has two-factor sign-in set up. */
    boolean existsByMfaEnabledAtIsNotNull();

    /** Row-locks the user so two simultaneous sign-ins can't both slip under the device limit. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") UUID id);

    boolean existsByEmailIgnoreCase(String email);

    long countByCompany_Id(UUID companyId);

    List<User> findByStatus(UserStatus status);

    List<User> findByRoleAndStatus(Role role, UserStatus status);

    List<User> findByCompany_IdAndStatus(UUID companyId, UserStatus status);

    List<User> findByCompany_IdAndRoleAndStatus(UUID companyId, Role role, UserStatus status);

    long countByStatus(UserStatus status);

    long countByRoleAndStatus(Role role, UserStatus status);

    long countByCompany_IdAndStatus(UUID companyId, UserStatus status);

    long countByCompany_IdAndRoleAndStatus(UUID companyId, Role role, UserStatus status);

    long countByDepartment_Id(UUID departmentId);

    /** Rows of {@code [departmentId, memberCount, employeeCount]} for every department that has members. */
    @Query("""
            select u.department.id, count(u),
                   sum(case when u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE then 1 else 0 end)
            from User u
            where u.department is not null
            group by u.department.id
            """)
    List<Object[]> countMembersByDepartment();

    @Modifying
    @Query("update User u set u.department = :to where u.department.id = :from")
    int moveDepartmentMembers(@Param("from") UUID from, @Param("to") Department to);

    @Modifying
    @Query("update User u set u.department = null where u.department.id = :from")
    int unassignDepartmentMembers(@Param("from") UUID from);

    List<User> findByRoleOrderByFullNameAsc(Role role);

    List<User> findByCompanyAndRoleOrderByFullNameAsc(Company company, Role role);

    List<User> findByCompany_IdAndRoleOrderByFullNameAsc(UUID companyId, Role role);

    /** Open self-registration requests, oldest first. */
    List<User> findByAwaitingApprovalTrueOrderByCreatedAtAsc();

    List<User> findByCompany_IdAndAwaitingApprovalTrueOrderByCreatedAtAsc(UUID companyId);

    /** Distinct (companyId, companyName, departmentName) among employees, for analytics filters. */
    @org.springframework.data.jpa.repository.Query("""
            SELECT DISTINCT u.company.id, u.company.name, d.name FROM User u LEFT JOIN u.department d
            WHERE u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE
              AND (:companyId IS NULL OR u.company.id = :companyId)""")
    java.util.List<Object[]> employeeCompanyDepartments(@org.springframework.data.repository.query.Param("companyId") java.util.UUID companyId);

    /**
     * Employees using a seat: active, invited or deactivated, not a pending access request.
     * Deactivating keeps the seat taken; only deleting an employee frees it.
     */
    @Query("""
            select count(u) from User u where u.company.id = :companyId
            and u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE and u.awaitingApproval = false""")
    long countSeatsUsed(@Param("companyId") UUID companyId);

    /** {@link #countSeatsUsed} for every company: [companyId, count]. */
    @Query("""
            select u.company.id, count(u) from User u
            where u.role = com.viralgaraj.lms.domain.enums.Role.EMPLOYEE and u.awaitingApproval = false
            group by u.company.id""")
    List<Object[]> countSeatsUsedByCompany();
}
