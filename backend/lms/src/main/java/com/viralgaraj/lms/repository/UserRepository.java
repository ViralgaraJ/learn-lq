package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.Company;
import com.viralgaraj.lms.domain.User;
import com.viralgaraj.lms.domain.enums.Role;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    List<User> findByRoleOrderByFullNameAsc(Role role);

    List<User> findByCompanyAndRoleOrderByFullNameAsc(Company company, Role role);

    List<User> findByCompany_IdAndRoleOrderByFullNameAsc(UUID companyId, Role role);
}
