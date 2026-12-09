import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AppResponse, Roles } from '../../../common';
import type { CurrentUser as ICurrentUser } from '../../../common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RoleGuard } from '../../../common/guards/role.guard';
import { RequiresModule } from '../../../common/decorators/requires-module.decorator';
import { SystemRole } from '../auth/enum/role.enum';
import {
  CreateCalendarEventDto,
  ListCalendarEventQueryDto,
  RetrieveCalendarEventDto,
  UpdateCalendarEventDto,
  CalendarWidgetQueryDto,
  CalendarBirthdaysQueryDto,
} from './dto/calendar.dto';
import { CalendarService } from './calendar.service';
// Open to every role; the service limits what each person can see and change.
@Controller('calendar')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(...Object.values(SystemRole))
@RequiresModule('any')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Post('events/add')
  @HttpCode(HttpStatus.CREATED)
  async addEvent(
    @CurrentUser() user: ICurrentUser,
    @Body() dto: CreateCalendarEventDto,
  ) {
    const data = await this.calendarService.addEvent(
      user.organizationId!,
      user,
      dto,
    );

    return AppResponse.success(
      'Calendar event created successfully',
      201,
      data,
    );
  }

  @Get('events/retrieve/all')
  async retrieveEvents(
    @CurrentUser() user: ICurrentUser,
    @Query() query: ListCalendarEventQueryDto,
  ) {
    const data = await this.calendarService.listEvents(
      user.organizationId!,
      user,
      query,
    );

    return AppResponse.success(
      'Calendar events retrieved successfully',
      200,
      data,
    );
  }

  @Get('events/retrieve/single')
  async retrieveEvent(
    @CurrentUser() user: ICurrentUser,
    @Query() dto: RetrieveCalendarEventDto,
  ) {
    const data = await this.calendarService.retrieveEvent(
      user.organizationId!,
      user,
      dto,
    );

    return AppResponse.success(
      'Calendar event retrieved successfully',
      200,
      data,
    );
  }

  @Patch('events/update')
  @HttpCode(HttpStatus.OK)
  async updateEvent(
    @CurrentUser() user: ICurrentUser,
    @Query() params: RetrieveCalendarEventDto,
    @Body() dto: UpdateCalendarEventDto,
  ) {
    const data = await this.calendarService.updateEvent(
      user.organizationId!,
      user,
      { ...dto, eventId: params.eventId },
    );

    return AppResponse.success(
      'Calendar event updated successfully',
      200,
      data,
    );
  }

  @Delete('events/remove')
  @HttpCode(HttpStatus.OK)
  async deleteEvent(
    @CurrentUser() user: ICurrentUser,
    @Query() dto: RetrieveCalendarEventDto,
  ) {
    const data = await this.calendarService.deleteEvent(
      user.organizationId!,
      user,
      dto,
    );

    return AppResponse.success(
      'Calendar event deleted successfully',
      200,
      data,
    );
  }

  @Get('widget/retrieve')
  async retrieveWidget(
    @CurrentUser() user: ICurrentUser,
    @Query() query: CalendarWidgetQueryDto,
  ) {
    const data = await this.calendarService.retrieveWidget(
      user.organizationId!,
      user,
      query,
    );

    return AppResponse.success(
      'Calendar widget retrieved successfully',
      200,
      data,
    );
  }

  @Get('birthdays/retrieve')
  async retrieveBirthdays(
    @CurrentUser() user: ICurrentUser,
    @Query() query: CalendarBirthdaysQueryDto,
  ) {
    const data = await this.calendarService.retrieveBirthdays(
      user.organizationId!,
      query,
    );

    return AppResponse.success('Birthdays retrieved successfully', 200, data);
  }
}
