// الهدف: إنشاء حساب المعلم الأول من طرفية الخادم دون تسجيل كلمة المرور.
// Purpose: Provision the first owner from the server console without recording the password.

using System.Text;
using Microsoft.AspNetCore.Identity;
using Workshop.Business;
using Workshop.Business.Abstractions;
using Workshop.Business.Entities;

namespace Workshop.Api.Authentication;

internal static class CreateOwnerCommand
{
    internal static async Task<int> RunAsync(IServiceProvider services)
    {
        var users = services.GetRequiredService<IWorkshopUserRepository>();
        if (await users.FindOwnerAsync(default) is not null)
        {
            Console.Error.WriteLine("حساب المعلم موجود بالفعل.");
            return 1;
        }

        if (Console.IsInputRedirected)
        {
            Console.Error.WriteLine("شغّل أمر إنشاء الحساب من طرفية تفاعلية.");
            return 1;
        }

        Console.Write("اسم المستخدم: ");
        var username = Console.ReadLine()?.Trim();
        if (string.IsNullOrEmpty(username) || username.Length > 100 || username.Any(char.IsControl))
        {
            Console.Error.WriteLine("أدخل اسم مستخدم صالحاً لا يتجاوز 100 محرف.");
            return 1;
        }

        var password = ReadPassword("كلمة المرور: ");
        if (password is null || password.Length is < 15 or > 1024 || string.IsNullOrWhiteSpace(password))
        {
            Console.Error.WriteLine("اختر كلمة مرور بين 15 و1024 محرفاً.");
            return 1;
        }

        if (!string.Equals(password, ReadPassword("أعد إدخال كلمة المرور: "), StringComparison.Ordinal))
        {
            Console.Error.WriteLine("كلمتا المرور غير متطابقتين.");
            return 1;
        }

        var owner = new WorkshopUser { Username = username };
        owner.PasswordHash = services.GetRequiredService<IPasswordHasher<WorkshopUser>>().HashPassword(owner, password);
        users.Add(owner);

        try
        {
            await services.GetRequiredService<IWorkshopUnitOfWork>().SaveAsync(default);
        }
        catch (PersistenceConflictException)
        {
            Console.Error.WriteLine("تعذّر إنشاء الحساب. تحقّق من عدم إنشائه في طرفية أخرى.");
            return 1;
        }

        Console.WriteLine("تم إنشاء حساب المعلم.");
        return 0;
    }

    private static string? ReadPassword(string prompt)
    {
        Console.Write(prompt);
        var password = new StringBuilder();
        var excessLength = 0;
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return excessLength == 0 ? password.ToString() : null;
            }

            if (key.Key == ConsoleKey.Escape)
            {
                Console.WriteLine();
                return null;
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (excessLength > 0)
                {
                    excessLength--;
                }
                else if (password.Length > 0)
                {
                    password.Length--;
                }
            }
            else if (!char.IsControl(key.KeyChar))
            {
                if (password.Length < 1024)
                {
                    password.Append(key.KeyChar);
                }
                else
                {
                    excessLength++;
                }
            }
        }
    }
}
