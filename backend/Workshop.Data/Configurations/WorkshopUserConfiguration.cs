// الهدف: تخزين حساب المعلم وفرض وجود حساب واحد لكل قاعدة بيانات.
// Purpose: Map the owner account and enforce one account per database.

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Workshop.Business.Entities;

namespace Workshop.Data.Configurations;

internal sealed class WorkshopUserConfiguration : IEntityTypeConfiguration<WorkshopUser>
{
    public void Configure(EntityTypeBuilder<WorkshopUser> builder)
    {
        builder.ToTable("workshop_users", table =>
            table.HasCheckConstraint("ck_workshop_users_owner", "id = 1"));
        builder.Property(user => user.Id).ValueGeneratedNever();
        builder.Property(user => user.Username).HasMaxLength(100);
        builder.Property(user => user.PasswordHash).HasMaxLength(512);
    }
}
